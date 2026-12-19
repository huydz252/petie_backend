import { test } from "node:test";
import assert from "node:assert/strict";
import { imageExtension, mediaExtension, validImageName, validMediaName } from "../services/s3.service.js";
test("image metadata comes from bytes rather than supplied extension", () => {
  assert.equal(imageExtension(Buffer.from([255, 216, 255, 0])), "jpg");
  assert.equal(imageExtension(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), "png");
  assert.throws(() => imageExtension(Buffer.from("<script>alert(1)</script>")));
  assert.throws(() => imageExtension(Buffer.alloc(4 * 1024 * 1024 + 1)));
});
test("MP4 upload is detected from bytes and has a size limit", () => {
  const mp4 = Buffer.from([0, 0, 0, 20, ...Buffer.from("ftypisom"), 0, 0, 0, 0]);
  assert.equal(mediaExtension(mp4), "mp4");
  assert.throws(() => mediaExtension(Buffer.alloc(12 * 1024 * 1024 + 1)));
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
