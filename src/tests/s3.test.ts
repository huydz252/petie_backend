import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import type { AddressInfo } from "node:net";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createApp } from "../app.js";
import { createTokenService } from "../services/token.service.js";
import type { AppConfig } from "../config/environment.js";
import {
  uploadPrivateMedia,
  readPrivateMedia,
  deletePrivateMedia,
} from "../services/media.service.js";
import { HttpError } from "../shared/http-error.js";
import {
  imageExtension,
  mediaExtension,
  parseMediaRange,
  validImageName,
  validMediaName,
} from "../services/s3.service.js";
test("image metadata comes from bytes rather than supplied extension", () => {
  assert.equal(imageExtension(Buffer.from([255, 216, 255, 0])), "jpg");
  assert.equal(imageExtension(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), "png");
  assert.throws(() => imageExtension(Buffer.from("<script>alert(1)</script>")));
  assert.throws(() => imageExtension(Buffer.alloc(4 * 1024 * 1024 + 1)));
});
test("MP4 upload is detected from bytes and has a size limit", () => {
  const mp4 = Buffer.from([0, 0, 0, 20, ...Buffer.from("ftypisom"), 0, 0, 0, 0]);
  assert.equal(mediaExtension(mp4), "mp4");
  const tooLargeMp4 = Buffer.alloc(25 * 1024 * 1024 + 1);
  Buffer.from("ftypisom").copy(tooLargeMp4, 4);
  assert.throws(() => mediaExtension(tooLargeMp4));
  assert.equal(validMediaName("12345678-1234-4123-8123-123456789abc.mp4"), true);
  assert.equal(validMediaName("../secret.mp4"), false);
});
test("S3 image retrieval cannot traverse to arbitrary keys", () => {
  assert.equal(validImageName("12345678-1234-4123-8123-123456789abc.png"), true);
  for (const name of [
    "../secret",
    "private.pdf",
    "uploads/test.jpg",
    "12345678-1234-4123-8123-123456789abc.svg",
  ])
    assert.equal(validImageName(name), false);
});

test("video byte ranges are bounded before requesting S3", () => {
  assert.deepEqual(parseMediaRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(parseMediaRange("bytes=900-", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseMediaRange("bytes=-100", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseMediaRange("bytes=0-9999", 1000), { start: 0, end: 999 });
  for (const range of ["bytes=1000-", "bytes=100-99", "bytes=-0", "bytes=0-1,5-6", "bytes=-"])
    assert.throws(() => parseMediaRange(range, 1000));
});

test("video HTTP ranges request only matching S3 bytes", async (t) => {
  const previousRegion = process.env.AWS_REGION;
  const previousBucket = process.env.AWS_S3_BUCKET_NAME;
  process.env.AWS_REGION = "ap-southeast-1";
  process.env.AWS_S3_BUCKET_NAME = "petie-test";
  const requestedRanges: string[] = [];
  t.mock.method(
    S3Client.prototype as unknown as { send: (command: unknown) => Promise<unknown> },
    "send",
    async (command: unknown) => {
      if (command instanceof HeadObjectCommand) return { ContentLength: 20 };
      if (command instanceof GetObjectCommand) {
        requestedRanges.push(command.input.Range ?? "");
        return {
          ContentType: "video/mp4",
          Body: { transformToByteArray: async () => Uint8Array.from([1, 2, 3, 4, 5]) },
        };
      }
      throw new Error("Unexpected S3 command");
    },
  );
  const config: AppConfig = {
    jwtSecret: "media-access-secret-at-least-32-characters",
    refreshSecret: "media-refresh-secret-at-least-32-characters",
    port: 0,
    trustProxy: false,
    corsOrigins: "http://localhost:5173",
    allowLocalhost: true,
  };
  const server = createServer(
    createApp(config, createTokenService(config), {
      broadcast() {},
      message() {},
      notificationChanged() {},
    }),
  );
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const name = "12345678-1234-4123-8123-123456789abc.mp4";
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/media/s3/${name}`;
    const partial = await fetch(url, { headers: { Range: "bytes=5-9" } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get("content-range"), "bytes 5-9/20");
    assert.equal((await partial.arrayBuffer()).byteLength, 5);
    assert.deepEqual(requestedRanges, ["bytes=5-9"]);
    const invalid = await fetch(url, { headers: { Range: "bytes=20-" } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("content-range"), "bytes */20");
    assert.deepEqual(requestedRanges, ["bytes=5-9"]);
  } finally {
    if (server.listening)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    if (previousRegion === undefined) delete process.env.AWS_REGION;
    else process.env.AWS_REGION = previousRegion;
    if (previousBucket === undefined) delete process.env.AWS_S3_BUCKET_NAME;
    else process.env.AWS_S3_BUCKET_NAME = previousBucket;
  }
});

test("medical images are stored privately and retrieved only from the owner's key", async (t) => {
  const previous = {
    region: process.env.AWS_REGION,
    bucket: process.env.AWS_S3_BUCKET_NAME,
    publicUrl: process.env.PUBLIC_URL,
  };
  process.env.AWS_REGION = "ap-southeast-1";
  process.env.AWS_S3_BUCKET_NAME = "petie-test";
  const keys: string[] = [];
  t.mock.method(
    S3Client.prototype as unknown as { send: (command: unknown) => Promise<unknown> },
    "send",
    async (command: unknown) => {
      if (command instanceof PutObjectCommand) {
        keys.push(command.input.Key ?? "");
        assert.equal(command.input.CacheControl, "private, no-store");
        return {};
      }
      if (command instanceof GetObjectCommand) {
        keys.push(command.input.Key ?? "");
        if (!command.input.Key?.startsWith("medical/owner/")) {
          const error = new Error("Not found");
          error.name = "NoSuchKey";
          throw error;
        }
        return {
          ContentType: "image/jpeg",
          Body: { transformToByteArray: async () => Uint8Array.from([255, 216, 255, 0]) },
        };
      }
      throw new Error("Unexpected S3 command");
    },
  );
  const config: AppConfig = {
    jwtSecret: "medical-access-secret-at-least-32-characters",
    refreshSecret: "medical-refresh-secret-at-least-32-characters",
    port: 0,
    trustProxy: false,
    corsOrigins: "http://localhost:5173",
    allowLocalhost: true,
  };
  const tokens = createTokenService(config);
  const server = createServer(
    createApp(config, tokens, {
      broadcast() {},
      message() {},
      notificationChanged() {},
    }),
  );
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.PUBLIC_URL = base;
    const ownerToken = tokens.issue("owner").accessToken;
    const otherToken = tokens.issue("other").accessToken;
    const upload = await fetch(base + "/api/v1/media/private", {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        content: Buffer.from([255, 216, 255, 0]).toString("base64"),
        extension: "jpeg",
      }),
    });
    assert.equal(upload.status, 201);
    const { url } = (await upload.json()) as { url: string };
    assert.match(url, /\/api\/v1\/media\/private\/[a-f0-9-]+\.jpg$/);
    assert.equal(keys[0]?.startsWith("medical/owner/"), true);
    assert.equal((await fetch(url)).status, 401);
    const denied = await fetch(url, { headers: { Authorization: `Bearer ${otherToken}` } });
    assert.equal(denied.status, 404);
    const own = await fetch(url, { headers: { Authorization: `Bearer ${ownerToken}` } });
    assert.equal(own.status, 200);
    assert.equal(own.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await own.arrayBuffer()), Buffer.from([255, 216, 255, 0]));
    assert.equal(keys[1]?.startsWith("medical/other/"), true);
    assert.equal(keys[2], keys[0]);
  } finally {
    if (server.listening)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    for (const [name, value] of Object.entries(previous)) {
      const key = { region: "AWS_REGION", bucket: "AWS_S3_BUCKET_NAME", publicUrl: "PUBLIC_URL" }[
        name as keyof typeof previous
      ];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("local private images disappear when their medical attachment is removed", async () => {
  const previousBucket = process.env.AWS_S3_BUCKET_NAME;
  delete process.env.AWS_S3_BUCKET_NAME;
  const owner = `test-${randomUUID()}`;
  let name: string | undefined;
  try {
    const { url } = await uploadPrivateMedia(
      Buffer.from([255, 216, 255, 0]).toString("base64"),
      "http://localhost:3000",
      owner,
    );
    name = new URL(url).pathname.split("/").at(-1)!;
    assert.deepEqual((await readPrivateMedia(name, owner)).bytes, Buffer.from([255, 216, 255, 0]));
    await deletePrivateMedia(name, owner);
    await assert.rejects(
      () => readPrivateMedia(name!, owner),
      (error: unknown) => error instanceof HttpError && error.status === 404,
    );
  } finally {
    if (name)
      await unlink(path.resolve("private_uploads", encodeURIComponent(owner), name)).catch(
        () => {},
      );
    await rmdir(path.resolve("private_uploads", encodeURIComponent(owner))).catch(() => {});
    if (previousBucket === undefined) delete process.env.AWS_S3_BUCKET_NAME;
    else process.env.AWS_S3_BUCKET_NAME = previousBucket;
  }
});
