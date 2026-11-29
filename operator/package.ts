import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { BACKUP_DUMP_MAX_BYTES, BACKUP_PACKAGE_MAX_BYTES } from "./limits";

const magic = Buffer.from("OCLR369\n");
const prefixSize = magic.length + 12;
const tagSize = 16;
const manifestLimit = 8192;

export type Manifest = {
  format: 1;
  createdAt: string;
  source: string;
  release: string;
  schema: string;
  postgres: number;
  media: false;
  mediaHash?: string;
  counts?: Record<string, string>;
  sha256: string;
};

function validateManifest(manifest: Manifest, digest: string) {
  if (
    !manifest ||
    manifest.format !== 1 ||
    manifest.media !== false ||
    typeof manifest.source !== "string" ||
    manifest.source.length > 120 ||
    !Number.isInteger(manifest.postgres) ||
    manifest.postgres < 14 ||
    manifest.postgres > 99 ||
    !Number.isFinite(Date.parse(manifest.createdAt)) ||
    !/^\d{4}-/.test(manifest.createdAt) ||
    !/^[a-f0-9]{64}$/.test(manifest.schema) ||
    !/^[a-f0-9]{40}$/.test(manifest.release) ||
    manifest.sha256 !== digest
  )
    throw Error("Invalid manifest");
}

export async function sealFile(
  dumpPath: string,
  packagePath: string,
  metadata: Omit<Manifest, "format" | "sha256" | "media">,
  key: Buffer,
  sha256: string,
) {
  const manifest: Manifest = { ...metadata, format: 1, media: false, sha256 };
  validateManifest(manifest, sha256);
  const header = Buffer.from(JSON.stringify(manifest));
  if (key.length !== 32 || header.length > manifestLimit)
    throw Error("Invalid package");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);

  async function* encrypt() {
    yield Buffer.concat([
      magic,
      iv,
      cipher.update(length),
      cipher.update(header),
    ]);
    let bytes = 0;
    const digest = createHash("sha256");
    for await (const chunk of createReadStream(dumpPath)) {
      bytes += chunk.length;
      if (bytes > BACKUP_DUMP_MAX_BYTES) throw Error("Invalid package");
      digest.update(chunk);
      yield cipher.update(chunk);
    }
    if (digest.digest("hex") !== sha256)
      throw Error("Dump changed during packaging");
    yield cipher.final();
    yield cipher.getAuthTag();
  }

  await pipeline(
    encrypt(),
    createWriteStream(packagePath, { flags: "wx", mode: 0o600, flush: true }),
  );
  return manifest;
}

// The caller owns the private scratch file and uses it only after this resolves.
export async function openFile(
  packagePath: string,
  dumpPath: string,
  key: Buffer,
) {
  const file = await open(packagePath, "r");
  try {
    const { size } = await file.stat();
    if (size < prefixSize + tagSize + 6 || size > BACKUP_PACKAGE_MAX_BYTES)
      throw Error("Invalid package");
    const prefix = Buffer.alloc(prefixSize);
    const tag = Buffer.alloc(tagSize);
    if (
      (await file.read(prefix, 0, prefixSize, 0)).bytesRead !== prefixSize ||
      !prefix.subarray(0, magic.length).equals(magic) ||
      (await file.read(tag, 0, tagSize, size - tagSize)).bytesRead !== tagSize
    )
      throw Error("Invalid package");
    const cipher = createDecipheriv(
      "aes-256-gcm",
      key,
      prefix.subarray(magic.length),
    );
    cipher.setAuthTag(tag);
    const digest = createHash("sha256");
    let pending = Buffer.alloc(0);
    let manifest: Manifest | undefined;

    async function* decrypt() {
      let bytes = 0;
      for await (const chunk of file.createReadStream({
        start: prefixSize,
        end: size - tagSize - 1,
        autoClose: false,
      })) {
        let plain = cipher.update(chunk);
        if (!manifest) {
          pending = Buffer.concat([pending, plain]);
          if (pending.length < 4) continue;
          const length = pending.readUInt32BE();
          if (length < 2 || length > manifestLimit)
            throw Error("Invalid manifest");
          const end = 4 + length;
          if (pending.length < end) continue;
          manifest = JSON.parse(
            pending.subarray(4, end).toString(),
          ) as Manifest;
          if (!manifest || typeof manifest !== "object")
            throw Error("Invalid manifest");
          plain = pending.subarray(end);
          pending = Buffer.alloc(0);
        }
        bytes += plain.length;
        if (bytes > BACKUP_DUMP_MAX_BYTES) throw Error("Invalid package");
        digest.update(plain);
        yield plain;
      }
      cipher.final();
    }

    await pipeline(
      decrypt(),
      createWriteStream(dumpPath, { flags: "wx", mode: 0o600 }),
    );
    if (!manifest) throw Error("Invalid manifest");
    validateManifest(manifest, digest.digest("hex"));
    return manifest;
  } finally {
    await file.close();
  }
}
