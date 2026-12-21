import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { medicalRepository } from "../repositories/medical.repository.js";
import { getS3Client, getS3Config, validImageName } from "./s3.service.js";

const retentionMs = 24 * 60 * 60 * 1000;

function privateName(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = /^\/api\/v1\/media\/private\/([^/]+)$/.exec(parsed.pathname);
    return !parsed.search && !parsed.hash && match && validImageName(match[1]) ? match[1] : null;
  } catch {
    return null;
  }
}

function parseKey(key: string): { ownerId: string; name: string } | null {
  const parts = key.split("/");
  if (parts.length !== 3 || parts[0] !== "medical" || !validImageName(parts[2])) return null;
  try {
    const ownerId = decodeURIComponent(parts[1]);
    return ownerId && encodeURIComponent(ownerId) === parts[1] ? { ownerId, name: parts[2] } : null;
  } catch {
    return null;
  }
}

export async function pruneUnreferencedPrivateMedia(options: { apply: boolean; now?: Date }) {
  const client = getS3Client();
  const bucket = getS3Config().bucket;
  const cutoff = new Date((options.now ?? new Date()).getTime() - retentionMs);
  const references = new Map<string, Set<string>>();
  const candidates: string[] = [];
  let scanned = 0;
  let skippedRecent = 0;
  let skippedUnknown = 0;
  let continuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: "medical/",
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents ?? []) {
      scanned++;
      const parsed = object.Key && parseKey(object.Key);
      if (!parsed || !object.LastModified) {
        skippedUnknown++;
        continue;
      }
      if (object.LastModified > cutoff) {
        skippedRecent++;
        continue;
      }
      let ownerReferences = references.get(parsed.ownerId);
      if (!ownerReferences) {
        const rows = await medicalRepository.attachmentUrlsForOwner(parsed.ownerId);
        ownerReferences = new Set(
          rows.flatMap(({ attachmentUrls }) =>
            attachmentUrls.map(privateName).filter((name): name is string => name !== null),
          ),
        );
        references.set(parsed.ownerId, ownerReferences);
      }
      if (ownerReferences.has(parsed.name)) continue;
      candidates.push(object.Key!);
      if (options.apply) {
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: object.Key }));
      }
    }
    if (page.IsTruncated && !page.NextContinuationToken)
      throw new Error("S3 omitted the continuation token for a truncated listing");
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return {
    scanned,
    candidates,
    deleted: options.apply ? candidates.length : 0,
    skippedRecent,
    skippedUnknown,
  };
}
