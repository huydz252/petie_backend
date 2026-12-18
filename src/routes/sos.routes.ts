import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { sosSchema, nearbySchema, resolveSchema } from "../schemas/sos.schema.js";
import { createSosService } from "../services/sos.service.js";
import type { RealtimeEvents } from "../realtime/events.js";
export function sosRoutes(events: RealtimeEvents) {
  const router = Router(),
    service = createSosService(events);
  router.post(
    "/sos",
    asyncHandler(async (req, res) =>
      res.status(201).json(await service.create(userId(req), sosSchema.parse(req.body))),
    ),
  );
  router.get(
    "/sos/nearby",
    asyncHandler(async (req, res) => res.json(await service.nearby(nearbySchema.parse(req.query)))),
  );
  router.patch(
    "/sos/:sosId/resolve",
    asyncHandler(async (req, res) =>
      res.json(
        await service.resolve(req.params.sosId, userId(req), resolveSchema.parse(req.body).status),
      ),
    ),
  );
  return router;
}
