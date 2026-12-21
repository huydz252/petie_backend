import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { HttpError } from "../shared/http-error.js";
import {
  uploadFileToS3,
  uploadPrivateImageToS3,
  readImageFromS3,
  readPrivateImageFromS3,
  deletePrivateImageFromS3,
  validImageName,
  validMediaName,
  mediaExtension,
  imageExtension,
} from "./s3.service.js";
export const uploadPath = path.resolve("uploads");
const privateUploadPath = path.resolve("private_uploads");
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
export async function uploadPrivateMedia(content: string, fallbackOrigin: string, userId: string) {
  const bytes = Buffer.from(content, "base64");
  let extension: "jpg" | "png" | "webp";
  try {
    extension = imageExtension(bytes);
  } catch {
    throw new HttpError(400, "Ảnh JPEG/PNG/WebP tối đa 4 MB");
  }
  if (process.env.AWS_S3_BUCKET_NAME?.trim()) {
    try {
      return {
        url: await uploadPrivateImageToS3(
          { buffer: bytes, mimetype: `image/${extension}` },
          userId,
        ),
      };
    } catch (error) {
      console.error(
        "Private S3 upload failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw new HttpError(502, "Không tải được ảnh y tế lên S3");
    }
  }
  const name = randomUUID() + "." + extension;
  const directory = path.join(privateUploadPath, encodeURIComponent(userId));
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, name), bytes);
  return {
    url:
      (process.env.PUBLIC_URL ?? fallbackOrigin).replace(/\/+$/, "") +
      "/api/v1/media/private/" +
      name,
  };
}
export async function readPrivateMedia(name: string, userId: string) {
  if (!validImageName(name)) throw new HttpError(404, "Không tìm thấy tệp");
  if (process.env.AWS_S3_BUCKET_NAME?.trim()) {
    try {
      return await readPrivateImageFromS3(name, userId);
    } catch (error) {
      if (error instanceof Error && ["NoSuchKey", "NotFound"].includes(error.name))
        throw new HttpError(404, "Không tìm thấy tệp");
      throw error;
    }
  }
  try {
    return {
      bytes: await readFile(path.join(privateUploadPath, encodeURIComponent(userId), name)),
      contentType: name.endsWith(".jpg") ? "image/jpeg" : `image/${name.split(".").at(-1)}`,
    };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      throw new HttpError(404, "Không tìm thấy tệp");
    throw error;
  }
}
export async function deletePrivateMedia(name: string, userId: string) {
  if (!validImageName(name)) throw new HttpError(404, "Không tìm thấy tệp");
  if (process.env.AWS_S3_BUCKET_NAME?.trim()) {
    await deletePrivateImageFromS3(name, userId);
    return;
  }
  try {
    await unlink(path.join(privateUploadPath, encodeURIComponent(userId), name));
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
}
