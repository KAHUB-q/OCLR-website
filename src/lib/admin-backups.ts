import { databaseIdentity } from "../../operator/identity";
import { BACKUP_PACKAGE_MAX_BYTES } from "../../operator/limits";
import { request, type IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import type { User } from "./auth/sessions";
import { staffAccess } from "./auth/staff";
import { remoteMode } from "./data-source";
import { inReadChannel } from "./read-channel";
import { HttpError } from "./http-error";
export function backupChannelAllowed() {
  return !remoteMode() && !inReadChannel();
}

export async function canManageBackups(actor: User) {
  return (
    backupChannelAllowed() &&
    (await staffAccess(actor)).some(
      (grant) => grant.role === "admin" && grant.editionSlug === null,
    )
  );
}

export async function authorizeBackupActor(actor: User | null) {
  if (!actor || !(await canManageBackups(actor)))
    throw new HttpError(403, "You do not have permission for this operation.");
  return actor;
}
export class BackupServiceError extends HttpError {
  constructor(public code: "not_configured" | "unreachable" | "rejected") {
    super(503, "Backup service is unavailable.");
  }
}
async function operatorResponse(
  path: string,
  method: string,
  actor: number,
  body?: ReadableStream<Uint8Array>,
) {
  const socketPath = process.env.OCLR_OPERATOR_SOCKET;
  if (!socketPath?.startsWith("/"))
    throw new BackupServiceError("not_configured");
  let identity: string;
  try {
    identity = databaseIdentity(process.env.DATABASE_URL || "");
  } catch {
    throw new BackupServiceError("not_configured");
  }
  return new Promise<IncomingMessage>((resolve, reject) => {
    const req = request(
      {
        socketPath,
        path,
        method,
        headers: {
          "X-OCLR-Actor": String(actor),
          "X-OCLR-Database": identity,
        },
      },
      (res) => {
        if (res.statusCode && res.statusCode < 300) {
          resolve(res);
          return;
        }
        res.resume();
        if (res.statusCode === 413)
          reject(new HttpError(413, "Backup file is too large."));
        else if (method === "GET" && path === "/jobs")
          reject(new BackupServiceError("rejected"));
        else
          reject(new HttpError(409, "Backup request could not be completed."));
      },
    );
    req.setTimeout(30000, () => req.destroy());
    req.on("error", () => reject(new BackupServiceError("unreachable")));
    if (body) {
      void pipeline(body as NodeReadableStream<Uint8Array>, req).catch(() => {
        reject(new BackupServiceError("unreachable"));
      });
    } else req.end();
  });
}

export async function operatorRequest(
  path: string,
  method: string,
  actor: number,
  body?: ReadableStream<Uint8Array>,
) {
  const response = await operatorResponse(path, method, actor, body);
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of response) {
      bytes += chunk.length;
      if (bytes > 1024 * 1024)
        throw new HttpError(502, "Backup service is unavailable.");
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new BackupServiceError("unreachable");
  }
  return Buffer.concat(chunks);
}

export async function operatorDownload(id: string, actor: number) {
  const response = await operatorResponse("/download/" + id, "GET", actor);
  const length = response.headers["content-length"];
  if (
    !length ||
    !/^\d+$/.test(length) ||
    Number(length) > BACKUP_PACKAGE_MAX_BYTES
  ) {
    response.destroy();
    throw new HttpError(502, "Backup service is unavailable.");
  }
  const body = Readable.toWeb(response, {
    strategy: {
      highWaterMark: 64 * 1024,
      size: (chunk: Uint8Array) => chunk.byteLength,
    },
  }) as ReadableStream<Uint8Array>;
  return { body, length };
}
