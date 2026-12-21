import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import type { AppConfig } from "./config/environment.js";
import { corsOptions } from "./config/cors.js";
import { apiRoutes } from "./routes/index.js";
import { errorHandler } from "./middleware/error-handler.js";
import { uploadPath } from "./services/media.service.js";
import type { TokenService } from "./services/token.service.js";
import type { RealtimeEvents } from "./realtime/events.js";
export function createApp(config: AppConfig, tokens: TokenService, events: RealtimeEvents) {
  const app = express();
  app.set("trust proxy", config.trustProxy);
  app.use(helmet(), cors(corsOptions(config)), rateLimit({ windowMs: 60000, limit: 200 }));
  app.post("/api/v1/media", express.json({ limit: "36mb" }));
  app.post("/api/v1/media/private", express.json({ limit: "6mb" }));
  app.use(express.json({ limit: "1mb" }));
  app.use(
    "/uploads",
    express.static(uploadPath, { dotfiles: "deny", immutable: true, maxAge: "7d" }),
  );
  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/v1", apiRoutes(tokens, events));
  app.use(errorHandler);
  return app;
}
