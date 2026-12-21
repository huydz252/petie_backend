import "dotenv/config";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";

export interface ImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
}
export function getS3Config() {
  const region = process.env.AWS_REGION?.trim();
  const bucket = process.env.AWS_S3_BUCKET_NAME?.trim();
  if (!region || !bucket)
    throw new Error("Cần cấu hình AWS_REGION và AWS_S3_BUCKET_NAME trong .env");
  return { region, bucket };
}
let client: S3Client | undefined;
export function getS3Client(): S3Client {
  return (client ??= new S3Client({ region: getS3Config().region, maxAttempts: 3 }));
}
export function imageExtension(bytes: Buffer): "jpg" | "png" | "webp" {
  if (!bytes.length || bytes.length > 4 * 1024 * 1024)
    throw new Error("Ảnh phải nhỏ hơn hoặc bằng 4 MB");
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP")
    return "webp";
  throw new Error("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP");
}
export function mediaExtension(bytes: Buffer): "jpg" | "png" | "webp" | "mp4" {
  if (
    bytes.length >= 12 &&
    bytes.length <= 25 * 1024 * 1024 &&
    bytes.toString("ascii", 4, 8) === "ftyp" &&
    ["isom", "iso2", "mp41", "mp42", "avc1"].includes(bytes.toString("ascii", 8, 12))
  )
    return "mp4";
  return imageExtension(bytes);
}
export function validImageName(name: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(
    name,
  );
}
export function validMediaName(name: string): boolean {
  return (
    validImageName(name) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.mp4$/.test(name)
  );
}
export async function uploadFileToS3(file: ImageFile): Promise<string> {
  const extension = mediaExtension(file.buffer);
  const name = `${randomUUID()}.${extension}`;
  const publicUrl = process.env.PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrl) throw new Error("Cần cấu hình PUBLIC_URL để hiển thị ảnh trên ứng dụng");
  const type =
    extension === "mp4" ? "video/mp4" : extension === "jpg" ? "image/jpeg" : `image/${extension}`;
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: getS3Config().bucket,
      Key: `uploads/${name}`,
      Body: file.buffer,
      ContentType: type,
      CacheControl: "public, max-age=86400, immutable",
    }),
  );
  // Stable application URL works even when S3 blocks public access.
  return `${publicUrl}/api/v1/media/s3/${name}`;
}
export async function uploadPrivateImageToS3(file: ImageFile, userId: string): Promise<string> {
  const extension = imageExtension(file.buffer);
  const name = `${randomUUID()}.${extension}`;
  const publicUrl = process.env.PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrl) throw new Error("Cần cấu hình PUBLIC_URL để hiển thị ảnh trên ứng dụng");
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: getS3Config().bucket,
      Key: `medical/${encodeURIComponent(userId)}/${name}`,
      Body: file.buffer,
      ContentType: extension === "jpg" ? "image/jpeg" : `image/${extension}`,
      CacheControl: "private, no-store",
    }),
  );
  return `${publicUrl}/api/v1/media/private/${name}`;
}
export async function readPrivateImageFromS3(name: string, userId: string) {
  if (!validImageName(name)) throw new Error("Invalid media name");
  const result = await getS3Client().send(
    new GetObjectCommand({
      Bucket: getS3Config().bucket,
      Key: `medical/${encodeURIComponent(userId)}/${name}`,
    }),
  );
  if (!result.Body) throw new Error("S3 returned an empty response");
  return {
    bytes: Buffer.from(await result.Body.transformToByteArray()),
    contentType: result.ContentType ?? "application/octet-stream",
  };
}
export async function deletePrivateImageFromS3(name: string, userId: string) {
  if (!validImageName(name)) throw new Error("Invalid media name");
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getS3Config().bucket,
      Key: `medical/${encodeURIComponent(userId)}/${name}`,
    }),
  );
}
export class InvalidMediaRange extends Error {
  constructor(public readonly total: number) {
    super("Invalid media byte range");
  }
}
export function parseMediaRange(range: string, total: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(total) || total < 1)
    throw new InvalidMediaRange(total);
  const first = match[1] ? Number(match[1]) : undefined;
  const last = match[2] ? Number(match[2]) : undefined;
  if (
    (first !== undefined && !Number.isSafeInteger(first)) ||
    (last !== undefined && !Number.isSafeInteger(last))
  )
    throw new InvalidMediaRange(total);
  const start = first ?? Math.max(0, total - last!);
  const end = first === undefined ? total - 1 : Math.min(last ?? total - 1, total - 1);
  if (start >= total || end < start || (first === undefined && last === 0))
    throw new InvalidMediaRange(total);
  return { start, end };
}
export async function readImageFromS3(name: string, range?: string) {
  if (!validMediaName(name)) throw new Error("Invalid media name");
  const key = `uploads/${name}`;
  const bucket = getS3Config().bucket;
  const total = range
    ? (await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }))).ContentLength
    : undefined;
  const slice = range ? parseMediaRange(range, total ?? 0) : undefined;
  const result = await getS3Client().send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...(slice ? { Range: `bytes=${slice.start}-${slice.end}` } : {}),
    }),
  );
  if (!result.Body) throw new Error("S3 returned an empty response");
  return {
    bytes: Buffer.from(await result.Body.transformToByteArray()),
    contentType: result.ContentType ?? "application/octet-stream",
    total,
    slice,
  };
}
