import { test } from "node:test";
import assert from "node:assert/strict";
import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { medicalRepository } from "../repositories/medical.repository.js";
import { pruneUnreferencedPrivateMedia } from "../services/private-media-prune.service.js";

test("private media pruning waits 24 hours and keeps referenced images", async (t) => {
  const previousRegion = process.env.AWS_REGION;
  const previousBucket = process.env.AWS_S3_BUCKET_NAME;
  process.env.AWS_REGION = "ap-southeast-1";
  process.env.AWS_S3_BUCKET_NAME = "petie-test";
  const now = new Date("2026-12-21T12:00:00Z");
  const old = new Date("2026-12-19T12:00:00Z");
  const recent = new Date("2026-12-21T11:00:00Z");
  const referenced = "12345678-1234-4123-8123-123456789abc.jpg";
  const orphan = "87654321-1234-4123-8123-123456789abc.png";
  const pending = "abcdef01-1234-4123-8123-123456789abc.webp";
  const deleted: string[] = [];
  let ownerLookups = 0;
  t.mock.method(medicalRepository, "attachmentUrlsForOwner", async (ownerId: string) => {
    ownerLookups++;
    assert.equal(ownerId, "owner");
    return [{ attachmentUrls: [`https://old.example/api/v1/media/private/${referenced}`] }];
  });
  t.mock.method(
    S3Client.prototype as unknown as { send: (command: unknown) => Promise<unknown> },
    "send",
    async (command: unknown) => {
      if (command instanceof ListObjectsV2Command) {
        assert.equal(command.input.Prefix, "medical/");
        if (!command.input.ContinuationToken)
          return {
            IsTruncated: true,
            NextContinuationToken: "next",
            Contents: [
              { Key: `medical/owner/${referenced}`, LastModified: old },
              { Key: `medical/owner/${orphan}`, LastModified: old },
            ],
          };
        assert.equal(command.input.ContinuationToken, "next");
        return {
          IsTruncated: false,
          Contents: [
            { Key: `medical/owner/${pending}`, LastModified: recent },
            { Key: "medical/owner/not-an-image.txt", LastModified: old },
          ],
        };
      }
      if (command instanceof DeleteObjectCommand) {
        deleted.push(command.input.Key ?? "");
        return {};
      }
      throw new Error("Unexpected S3 command");
    },
  );
  try {
    const dryRun = await pruneUnreferencedPrivateMedia({ apply: false, now });
    assert.deepEqual(dryRun, {
      scanned: 4,
      candidates: [`medical/owner/${orphan}`],
      deleted: 0,
      skippedRecent: 1,
      skippedUnknown: 1,
    });
    assert.deepEqual(deleted, []);
    const applied = await pruneUnreferencedPrivateMedia({ apply: true, now });
    assert.equal(applied.deleted, 1);
    assert.deepEqual(deleted, [`medical/owner/${orphan}`]);
    assert.equal(ownerLookups, 2);
  } finally {
    if (previousRegion === undefined) delete process.env.AWS_REGION;
    else process.env.AWS_REGION = previousRegion;
    if (previousBucket === undefined) delete process.env.AWS_S3_BUCKET_NAME;
    else process.env.AWS_S3_BUCKET_NAME = previousBucket;
  }
});
