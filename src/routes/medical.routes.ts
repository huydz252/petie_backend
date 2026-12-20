import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { medicalSchema, medicalUpdateSchema } from "../schemas/medical.schema.js";
import { medicalService } from "../services/medical.service.js";
export function medicalRoutes() {
  const router = Router();
  router.post(
    "/pets/:petId/medical",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await medicalService.create(req.params.petId, userId(req), medicalSchema.parse(req.body)),
        ),
    ),
  );
  router.get(
    "/pets/:petId/medical",
    asyncHandler(async (req, res) =>
      res.json(await medicalService.forPet(req.params.petId, userId(req))),
    ),
  );
  router.get(
    "/medical",
    asyncHandler(async (req, res) => res.json(await medicalService.forOwner(userId(req)))),
  );
  router.patch(
    "/medical/:id",
    asyncHandler(async (req, res) =>
      res.json(
        await medicalService.update(
          req.params.id,
          userId(req),
          medicalUpdateSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.delete(
    "/medical/:id",
    asyncHandler(async (req, res) =>
      res.json(await medicalService.delete(req.params.id, userId(req))),
    ),
  );
  return router;
}
