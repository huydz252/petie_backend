import { z } from "zod";
import { PetSpecies } from "@prisma/client";
import { mediaUrl, text } from "./common.schema.js";
export const feedSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  species: z.nativeEnum(PetSpecies).optional(),
  mediaOnly: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  videoOnly: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  storiesOnly: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});
export const postSchema = z
  .object({
    caption: z.string().max(5000).optional(),
    mediaUrls: z.array(mediaUrl).max(10).default([]),
    petIds: z.array(z.string()).max(10).default([]),
    isStory: z.boolean().default(false),
  })
  .refine(
    (v) => v.isStory
      ? v.mediaUrls.length > 0 && v.petIds.length > 0
      : Boolean(v.caption?.trim()) || v.mediaUrls.length > 0,
    "Tin cần ảnh hoặc video và một thú cưng",
  );
export const commentSchema = z.object({ content: text, parentId: z.string().uuid().optional() });
export const commentsPageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  cursor: z.string().min(1).optional(),
});
export const postUpdateSchema = z
  .object({
    caption: z.string().max(5000).optional(),
    mediaUrls: z.array(mediaUrl).max(10).optional(),
    petIds: z.array(z.string()).max(10).optional(),
  })
  .refine(
    (value) =>
      value.caption !== undefined || value.mediaUrls !== undefined || value.petIds !== undefined,
    {
      message: "Cần có nội dung để cập nhật",
    },
  );
export type FeedInput = z.infer<typeof feedSchema>;
export type PostInput = z.infer<typeof postSchema>;
export type PostUpdate = z.infer<typeof postUpdateSchema>;
export type CommentsPageInput = z.infer<typeof commentsPageSchema>;
