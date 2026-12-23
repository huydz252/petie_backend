import { chatRepository } from "../repositories/chat.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { HttpError } from "../shared/http-error.js";
import type { RealtimeEvents } from "../realtime/events.js";
import type { MessageInput, MessagesPageInput } from "../schemas/chat.schema.js";
export async function requireRoomMember(roomId: string, userId: string) {
  if (!(await chatRepository.membership(roomId, userId)))
    throw new HttpError(403, "Bạn không thuộc cuộc trò chuyện");
}
export function createChatService(events: RealtimeEvents) {
  return {
    async room(userId: string, otherId: string) {
      if (userId === otherId) throw new HttpError(400, "Không thể nhắn tin cho chính mình");
      if (!(await userRepository.exists(otherId)))
        throw new HttpError(404, "Không tìm thấy người nhận");
      return chatRepository.getOrCreateRoom(userId, otherId);
    },
    async rooms(userId: string) {
      const [rooms, unreadCounts] = await Promise.all([
        chatRepository.rooms(userId),
        chatRepository.unreadCounts(userId),
      ]);
      const unreadByRoom = new Map(unreadCounts.map((row) => [row.roomId, row.unreadCount]));
      return rooms
        .map((room) => {
          const other = room.members.find((member) => member.userId !== userId)?.user;
          const latest = room.messages[0];
          const lastMessage =
            latest?.content ||
            (latest?.postId ? "Đã chia sẻ một bài viết" : latest?.mediaUrl
              ? latest.mediaUrl.split("?")[0].toLowerCase().endsWith(".mp4")
                ? "Đã gửi video"
                : "Đã gửi ảnh"
              : "");
          return {
            id: room.id,
            otherUserId: other?.id ?? null,
            name: other?.fullName ?? "Trò chuyện",
            avatarUrl: other?.avatarUrl ?? null,
            lastMessage,
            lastMessageSenderId: latest?.senderId ?? null,
            lastMessageAt: latest?.createdAt ?? room.createdAt,
            unreadCount: unreadByRoom.get(room.id) ?? 0,
          };
        })
        .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
    },
    async messages(roomId: string, userId: string) {
      await requireRoomMember(roomId, userId);
      return (await chatRepository.messages(roomId)).reverse();
    },
    async messagePage(roomId: string, userId: string, page: MessagesPageInput) {
      await requireRoomMember(roomId, userId);
      return chatRepository.messagePage(roomId, page);
    },
    markRead(roomId: string, userId: string) {
      return chatRepository.markRead(roomId, userId);
    },
    async send(roomId: string, userId: string, input: MessageInput) {
      const memberIds = await chatRepository.memberIds(roomId);
      if (!memberIds.includes(userId)) throw new HttpError(403, "Bạn không thuộc cuộc trò chuyện");
      if (input.postId && !(await chatRepository.postExists(input.postId)))
        throw new HttpError(404, "Không tìm thấy bài viết để chia sẻ");
      const message = await chatRepository.createMessage(
        roomId,
        userId,
        input.content,
        input.mediaUrl,
        memberIds,
        input.postId,
      );
      events.message(roomId, message, memberIds);
      return message;
    },
  };
}
