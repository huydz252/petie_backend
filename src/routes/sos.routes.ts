import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { sosSchema, nearbySchema, resolveSchema, sightingSchema } from "../schemas/sos.schema.js";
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
    asyncHandler(async (req, res) =>
      res.json(await service.nearby(userId(req), nearbySchema.parse(req.query))),
    ),
  );
  router.get(
    "/sos/:sosId",
    asyncHandler(async (req, res) => res.json(await service.detail(req.params.sosId, userId(req)))),
  );
  router.post(
    "/sos/:sosId/sightings",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await service.reportSighting(
            req.params.sosId,
            userId(req),
            sightingSchema.parse(req.body),
          ),
        ),
    ),
  );
  router.get(
    "/sos/:sosId/sightings",
    asyncHandler(async (req, res) =>
      res.json(await service.sightings(req.params.sosId, userId(req))),
    ),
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
