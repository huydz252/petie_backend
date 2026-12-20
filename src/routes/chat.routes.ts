import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { roomSchema, messageSchema, messagesPageSchema } from "../schemas/chat.schema.js";
import { createChatService } from "../services/chat.service.js";
import type { RealtimeEvents } from "../realtime/events.js";
export function chatRoutes(events: RealtimeEvents) {
  const router = Router(),
    service = createChatService(events);
  router.post(
    "/chat/rooms",
    asyncHandler(async (req, res) =>
      res.json(await service.room(userId(req), roomSchema.parse(req.body).userId)),
    ),
  );
  router.get(
    "/chat/rooms",
    asyncHandler(async (req, res) => res.json(await service.rooms(userId(req)))),
  );
  router.put(
    "/chat/rooms/:roomId/read",
    asyncHandler(async (req, res) =>
      res.json(await service.markRead(req.params.roomId, userId(req))),
    ),
  );
  router.get(
    "/chat/rooms/:roomId/messages",
    asyncHandler(async (req, res) =>
      res.json(await service.messages(req.params.roomId, userId(req))),
    ),
  );
  router.get(
    "/chat/rooms/:roomId/messages/page",
    asyncHandler(async (req, res) =>
      res.json(
        await service.messagePage(
          req.params.roomId,
          userId(req),
          messagesPageSchema.parse(req.query),
        ),
      ),
    ),
  );
  router.post(
    "/chat/rooms/:roomId/messages",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(await service.send(req.params.roomId, userId(req), messageSchema.parse(req.body))),
    ),
  );
  return router;
}
