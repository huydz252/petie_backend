import { chatRepository } from "../repositories/chat.repository.js";
import { HttpError } from "../shared/http-error.js";
import type { RealtimeEvents } from "../realtime/events.js";
import type { MessageInput } from "../schemas/chat.schema.js";
export async function requireRoomMember(roomId: string, userId: string) {
  if (!(await chatRepository.membership(roomId, userId)))
    throw new HttpError(403, "Bạn không thuộc cuộc trò chuyện");
}
export function createChatService(events: RealtimeEvents) {
  return {
    async room(userId: string, otherId: string) {
      if (userId === otherId) throw new HttpError(400, "Không thể nhắn tin cho chính mình");
      return (
        (await chatRepository.findRoom(userId, otherId)) ??
        (await chatRepository.createRoom(userId, otherId))
      );
    },
    async rooms(userId: string) {
      return (await chatRepository.rooms(userId)).map((room) => ({
        id: room.id,
        name: room.members.find((m) => m.userId !== userId)?.user.fullName ?? "Trò chuyện",
        lastMessage: room.messages[0]?.content ?? "",
      }));
    },
    async messages(roomId: string, userId: string) {
      await requireRoomMember(roomId, userId);
      return (await chatRepository.messages(roomId)).reverse();
    },
    async send(roomId: string, userId: string, input: MessageInput) {
      await requireRoomMember(roomId, userId);
      const message = await chatRepository.createMessage(
        roomId,
        userId,
        input.content,
        input.mediaUrl,
      );
      events.message(roomId, message);
      return message;
    },
  };
}
