import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import type { AppConfig } from "../config/environment.js";
import { corsOptions } from "../config/cors.js";
import type { TokenService } from "../services/token.service.js";
import { createChatService, requireRoomMember } from "../services/chat.service.js";
import { socketRoomSchema, socketMessageSchema } from "../schemas/chat.schema.js";
import type { RealtimeEvents } from "./events.js";
export function createRealtime(http: HttpServer, config: AppConfig, tokens: TokenService) {
  const io = new Server(http, { cors: corsOptions(config) });
  const events: RealtimeEvents = {
    broadcast: (event, payload) => {
      io.emit(event, payload);
    },
    message: (_roomId, payload, memberIds) => {
      io.to(memberIds.map((id) => `user:${id}`)).emit("new_message", payload);
    },
    notificationChanged: (userId) => {
      io.to(`user:${userId}`).emit("notification_updated");
    },
  };
  const chat = createChatService(events);
  io.use((socket, next) => {
    try {
      socket.data.userId = tokens.verifyAccess(socket.handshake.auth.token);
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });
  io.on("connection", (socket) => {
    void socket.join(`user:${socket.data.userId}`);
    socket.on("join_room", async (value: unknown, ack?: (data: unknown) => void) => {
      try {
        const room = socketRoomSchema.parse(value);
        await requireRoomMember(room, socket.data.userId);
        await socket.join(room);
        ack?.({ ok: true });
      } catch {
        ack?.({ error: "Forbidden" });
      }
    });
    socket.on("send_message", async (value: unknown, ack?: (data: unknown) => void) => {
      try {
        const data = socketMessageSchema.parse(value);
        ack?.(
          await chat.send(data.roomId, socket.data.userId, {
            content: data.content,
            mediaUrl: data.mediaUrl,
          }),
        );
      } catch {
        ack?.({ error: "Cannot send message" });
      }
    });
  });
  return { io, events };
}
