import { test } from "node:test";
import assert from "node:assert/strict";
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

test("video byte ranges are bounded before requesting S3", () => {
  assert.deepEqual(parseMediaRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(parseMediaRange("bytes=900-", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseMediaRange("bytes=-100", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseMediaRange("bytes=0-9999", 1000), { start: 0, end: 999 });
  for (const range of ["bytes=1000-", "bytes=100-99", "bytes=-0", "bytes=0-1,5-6", "bytes=-"])
    assert.throws(() => parseMediaRange(range, 1000));
});
