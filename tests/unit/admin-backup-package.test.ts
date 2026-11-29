import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openFile, sealFile } from "../../operator/package";

const metadata = {
  createdAt: "2026-10-30T00:00:00.000Z",
  source: "synthetic-test",
  release: "a".repeat(40),
  schema: "b".repeat(64),
  postgres: 17,
};

describe("private backup package", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "oclr-package-test-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("round trips only with the operator key and authenticates all bytes", async () => {
    const key = randomBytes(32);
    const dump = randomBytes(192 * 1024);
    const dumpPath = join(root, "source");
    const packagePath = join(root, "package");
    const outputPath = join(root, "output");
    writeFileSync(dumpPath, dump);
    const sha256 = createHash("sha256").update(dump).digest("hex");
    const manifest = await sealFile(
      dumpPath,
      packagePath,
      metadata,
      key,
      sha256,
    );
    const bundle = readFileSync(packagePath);
    expect(bundle.includes(dump)).toBe(false);
    expect(await openFile(packagePath, outputPath, key)).toEqual(manifest);
    expect(readFileSync(outputPath)).toEqual(dump);
    await expect(
      openFile(packagePath, join(root, "wrong-key"), randomBytes(32)),
    ).rejects.toThrow();
    for (const index of [8, 20, bundle.length - 1]) {
      const corrupt = Buffer.from(bundle);
      corrupt[index] ^= 1;
      writeFileSync(packagePath, corrupt);
      await expect(
        openFile(packagePath, join(root, `corrupt-${index}`), key),
      ).rejects.toThrow();
    }
  });

  it("reads the original authenticated format and rejects invalid packages", async () => {
    const key = randomBytes(32);
    const dump = Buffer.from("original package layout");
    const iv = randomBytes(12);
    const manifest = {
      ...metadata,
      format: 1,
      media: false,
      sha256: createHash("sha256").update(dump).digest("hex"),
    };
    const header = Buffer.from(JSON.stringify(manifest));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(header.length);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const bundle = Buffer.concat([
      Buffer.from("OCLR369\n"),
      iv,
      cipher.update(Buffer.concat([length, header, dump])),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    const packagePath = join(root, "package");
    const outputPath = join(root, "output");
    writeFileSync(packagePath, bundle);
    expect(await openFile(packagePath, outputPath, key)).toEqual(manifest);
    expect(readFileSync(outputPath)).toEqual(dump);
    writeFileSync(packagePath, bundle.subarray(0, 25));
    await expect(
      openFile(packagePath, join(root, "truncated"), key),
    ).rejects.toThrow();
    await expect(
      sealFile(
        outputPath,
        packagePath,
        { ...metadata, schema: "invalid" },
        key,
        manifest.sha256,
      ),
    ).rejects.toThrow("Invalid manifest");
  });
});
