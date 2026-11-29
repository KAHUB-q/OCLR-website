import { queueAdminBackupWrite } from "@/lib/admin-operations-write-contracts";
import {
  operatorDownload,
  operatorRequest,
  BackupServiceError,
} from "@/lib/admin-backups";
import { requireBackupActor } from "@/lib/auth/backup-request";
import { apiError, HttpError, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
export async function GET(request: Request) {
  try {
    const actor = await requireBackupActor(),
      id = new URL(request.url).searchParams.get("download");
    if (id) {
      if (!/^[a-f0-9-]{36}$/.test(id))
        throw new HttpError(400, "Invalid request.");
      const { body, length } = await operatorDownload(id, actor.osuId);
      return new Response(body, {
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Length": length,
          "Content-Disposition": `attachment; filename="${id}.oclr"`,
        },
      });
    }
    const data = await operatorRequest("/jobs", "GET", actor.osuId);
    return new Response(new Uint8Array(data), {
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    if (error instanceof BackupServiceError)
      return Response.json(
        { error: error.message, code: error.code },
        { status: error.status, headers },
      );
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const actor = await requireBackupActor();
    const url = new URL(request.url);
    const action = queueAdminBackupWrite.query.action.safeParse(
      url.searchParams.get("action"),
    );
    if (!action.success) throw new HttpError(400, "Invalid request.");
    if (
      Number(request.headers.get("content-length")) > queueAdminBackupWrite.maxBodyBytes
    )
      throw new HttpError(413, "Backup file is too large.");
    const query = new URLSearchParams({ action: action.data });
    for (const key of ["source", "confirm"])
      if (url.searchParams.has(key)) query.set(key, url.searchParams.get(key)!);
    const data = await operatorRequest(
      "/jobs?" + query,
      "POST",
      actor.osuId,
      request.body ?? undefined,
    );
    return new Response(new Uint8Array(data), {
      status: queueAdminBackupWrite.successStatus,
      headers: { ...headers, "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof BackupServiceError)
      return Response.json(
        { error: error.message, code: error.code },
        { status: error.status, headers },
      );
    return apiError(error);
  }
}
