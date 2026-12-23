import { z } from "zod";
import { mediaUrl, text } from "./common.schema.js";
export const roomSchema = z.object({ userId: z.string().trim().min(1) });
export const messageSchema = z
  .object({ content: z.string().trim().max(2000).default(""), mediaUrl: mediaUrl.optional(), postId: z.string().uuid().optional() })
  .refine(
    (value) => Boolean(value.content) || Boolean(value.mediaUrl) || Boolean(value.postId),
    "Tin nhắn cần nội dung, ảnh hoặc bài viết",
  );
export const socketRoomSchema = z.string().trim().min(1);
export const socketMessageSchema = messageSchema.and(z.object({ roomId: socketRoomSchema }));
export const messagesPageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
export type MessageInput = z.infer<typeof messageSchema>;
export type MessagesPageInput = z.infer<typeof messagesPageSchema>;
