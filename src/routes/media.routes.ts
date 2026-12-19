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
      if (req.params.name.endsWith(".mp4")) {
        const total = image.bytes.length;
        res.setHeader("Accept-Ranges", "bytes");
        const range = req.headers.range;
        if (range) {
          const match = /^bytes=(\d+)-(\d*)$/.exec(range);
          const start = match ? Number(match[1]) : NaN;
          const end = match && match[2] ? Number(match[2]) : total - 1;
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= total || end < start) {
            res.setHeader("Content-Range", `bytes */${total}`);
            return res.status(416).end();
          }
          const last = Math.min(end, total - 1);
          res.setHeader("Content-Range", `bytes ${start}-${last}/${total}`);
          res.setHeader("Content-Length", last - start + 1);
          return res.status(206).send(image.bytes.subarray(start, last + 1));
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
