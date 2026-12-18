import { Router } from "express";
import { asyncHandler } from "../shared/http.js";
import { uploadSchema } from "../schemas/media.schema.js";
import { uploadMedia, readMedia } from "../services/media.service.js";
export function publicMediaRoutes() {
  const router = Router();
  router.get(
    "/media/s3/:name",
    asyncHandler(async (req, res) => {
      const image = await readMedia(req.params.name);
      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "public, max-age=86400, immutable");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.send(image.bytes);
    }),
  );
  return router;
}
export function mediaRoutes() {
  const router = Router();
  router.post(
    "/media",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await uploadMedia(
            uploadSchema.parse(req.body).content,
            req.protocol + "://" + req.get("host"),
          ),
        ),
    ),
  );
  return router;
}
