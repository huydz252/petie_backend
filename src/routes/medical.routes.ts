import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { medicalSchema } from "../schemas/medical.schema.js";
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
  return router;
}
