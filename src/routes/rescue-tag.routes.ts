import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler, userId } from "../shared/http.js";
import { rescueTagToggleSchema, rescueTagReportSchema } from "../schemas/rescue-tag.schema.js";
import { rescueTagService } from "../services/rescue-tag.service.js";
import type { RealtimeEvents } from "../realtime/events.js";
import type { TokenService } from "../services/token.service.js";
import { HttpError } from "../shared/http-error.js";

const reportLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5 });

export function publicRescueTagRoutes(events: RealtimeEvents, tokens: TokenService) {
  const router = Router();
  router.get(
    "/rescue-tags/:code",
    asyncHandler(async (req, res) => res.json(await rescueTagService.publicPet(req.params.code))),
  );
  router.post(
    "/rescue-tags/:code/reports",
    reportLimit,
    asyncHandler(async (req, res) => {
      const authorization = req.headers.authorization;
      const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
      let reporterId: string | undefined;
      if (token) {
        try {
          reporterId = tokens.verifyAccess(token);
        } catch {
          throw new HttpError(401, "Vui lòng đăng nhập lại");
        }
      }
      res
        .status(201)
        .json(
          await rescueTagService.report(
            req.params.code,
            rescueTagReportSchema.parse(req.body),
            events,
            reporterId,
          ),
        );
    }),
  );
  return router;
}

export function ownerRescueTagRoutes() {
  const router = Router();
  router.get(
    "/pets/:petId/rescue-tag",
    asyncHandler(async (req, res) =>
      res.json(await rescueTagService.ownerTag(req.params.petId, userId(req))),
    ),
  );
  router.put(
    "/pets/:petId/rescue-tag",
    asyncHandler(async (req, res) =>
      res.json(
        await rescueTagService.setEnabled(
          req.params.petId,
          userId(req),
          rescueTagToggleSchema.parse(req.body).enabled,
        ),
      ),
    ),
  );
  router.post(
    "/pets/:petId/rescue-tag/rotate",
    asyncHandler(async (req, res) =>
      res.json(await rescueTagService.rotate(req.params.petId, userId(req))),
    ),
  );
  router.get(
    "/pets/:petId/rescue-tag/reports",
    asyncHandler(async (req, res) =>
      res.json(await rescueTagService.reports(req.params.petId, userId(req))),
    ),
  );
  return router;
}
