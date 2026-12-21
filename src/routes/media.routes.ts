import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import { uploadSchema } from "../schemas/media.schema.js";
import {
  uploadMedia,
  uploadPrivateMedia,
  readMedia,
  readPrivateMedia,
} from "../services/media.service.js";
import { InvalidMediaRange } from "../services/s3.service.js";
export function publicMediaRoutes() {
  const router = Router();
  router.get(
    "/media/s3/:name",
    asyncHandler(async (req, res) => {
      const video = req.params.name.endsWith(".mp4");
      let image;
      try {
        image = await readMedia(req.params.name, video ? req.headers.range : undefined);
      } catch (error) {
        if (!(error instanceof InvalidMediaRange)) throw error;
        res.setHeader("Content-Range", `bytes */${error.total}`);
        return res.status(416).end();
      }
      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "public, max-age=86400, immutable");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      if (video) {
        res.setHeader("Accept-Ranges", "bytes");
        if (image.slice) {
          res.setHeader(
            "Content-Range",
            `bytes ${image.slice.start}-${image.slice.end}/${image.total}`,
          );
          res.setHeader("Content-Length", image.bytes.length);
          return res.status(206).send(image.bytes);
        }
      }
      res.send(image.bytes);
    }),
  );
  return router;
}
export function mediaRoutes() {
  const router = Router();
  router.post(
    "/media/private",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await uploadPrivateMedia(
            uploadSchema.parse(req.body).content,
            req.protocol + "://" + req.get("host"),
            userId(req),
          ),
        ),
    ),
  );
  router.get(
    "/media/private/:name",
    asyncHandler(async (req, res) => {
      const image = await readPrivateMedia(req.params.name, userId(req));
      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.send(image.bytes);
    }),
  );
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
