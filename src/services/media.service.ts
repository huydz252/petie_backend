import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { HttpError } from "../shared/http-error.js";
import { uploadFileToS3, readImageFromS3, validMediaName, mediaExtension } from "./s3.service.js";
export const uploadPath = path.resolve("uploads");
export async function uploadMedia(content: string, fallbackOrigin: string) {
  const bytes = Buffer.from(content, "base64");
  let extension: "jpg" | "png" | "webp" | "mp4";
  try {
    extension = mediaExtension(bytes);
  } catch {
    throw new HttpError(400, "Ảnh JPEG/PNG/WebP tối đa 4 MB; video MP4 tối đa 12 MB");
  }
  if (process.env.AWS_S3_BUCKET_NAME?.trim()) {
    try {
      return {
        url: await uploadFileToS3({
          buffer: bytes,
          mimetype:
            extension === "mp4"
              ? "video/mp4"
              : extension === "jpg"
                ? "image/jpeg"
                : "image/" + extension,
        }),
      };
    } catch (error) {
      console.error("S3 upload failed:", error instanceof Error ? error.name : "UnknownError");
      throw new HttpError(
        502,
        "Không tải được ảnh lên S3. Kiểm tra bucket, region và quyền IAM trên server.",
      );
    }
  }
  const name = randomUUID() + "." + extension;
  await mkdir(uploadPath, { recursive: true });
  await writeFile(path.join(uploadPath, name), bytes);
  return { url: (process.env.PUBLIC_URL ?? fallbackOrigin) + "/uploads/" + name };
}
export async function readMedia(name: string, range?: string) {
  if (!validMediaName(name)) throw new HttpError(404, "Không tìm thấy tệp");
  try {
    return await readImageFromS3(name, range);
  } catch (error) {
    if (error instanceof Error && ["NoSuchKey", "NotFound"].includes(error.name))
      throw new HttpError(404, "Không tìm thấy ảnh");
    throw error;
  }
}
