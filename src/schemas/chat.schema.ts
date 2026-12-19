import { z } from "zod";
import { mediaUrl, text } from "./common.schema.js";
export const roomSchema = z.object({ userId: z.string().trim().min(1) });
export const messageSchema = z
  .object({ content: z.string().trim().max(2000).default(""), mediaUrl: mediaUrl.optional() })
  .refine(
    (value) => Boolean(value.content) || Boolean(value.mediaUrl),
    "Tin nhắn cần nội dung hoặc ảnh",
  );
export const socketRoomSchema = z.string();
export const socketMessageSchema = z.object({ roomId: z.string(), content: text });
export type MessageInput = z.infer<typeof messageSchema>;
