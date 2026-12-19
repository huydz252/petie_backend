import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { searchSchema } from "../schemas/search.schema.js";
import { searchService } from "../services/search.service.js";

export function searchRoutes() {
  const router = Router();
  router.get(
    "/search",
    asyncHandler(async (req, res) =>
      res.json(await searchService.search(userId(req), searchSchema.parse(req.query))),
    ),
  );
  return router;
}
