import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { petSchema, updatePetSchema } from "../schemas/pet.schema.js";
import { petService } from "../services/pet.service.js";
export function petRoutes() {
  const router = Router();
  router.get(
    "/pets",
    asyncHandler(async (req, res) => res.json(await petService.list(userId(req)))),
  );
  router.post(
    "/pets",
    asyncHandler(async (req, res) =>
      res.status(201).json(await petService.create(userId(req), petSchema.parse(req.body))),
    ),
  );
  router.get(
    "/pets/:petId",
    asyncHandler(async (req, res) =>
      res.json(await petService.detail(req.params.petId, userId(req))),
    ),
  );
  router.put(
    "/pets/:petId",
    asyncHandler(async (req, res) =>
      res.json(
        await petService.update(req.params.petId, userId(req), updatePetSchema.parse(req.body)),
      ),
    ),
  );
  return router;
}
