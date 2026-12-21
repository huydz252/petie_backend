import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import type { TokenService } from "../services/token.service.js";
import type { RealtimeEvents } from "../realtime/events.js";
import { authRoutes } from "./auth.routes.js";
import { publicMediaRoutes, mediaRoutes } from "./media.routes.js";
import { userRoutes } from "./user.routes.js";
import { petRoutes } from "./pet.routes.js";
import { postRoutes } from "./post.routes.js";
import { medicalRoutes } from "./medical.routes.js";
import { sosRoutes } from "./sos.routes.js";
import { chatRoutes } from "./chat.routes.js";
import { searchRoutes } from "./search.routes.js";
import { notificationRoutes } from "./notification.routes.js";
import { publicRescueTagRoutes, ownerRescueTagRoutes } from "./rescue-tag.routes.js";
export function apiRoutes(tokens: TokenService, events: RealtimeEvents) {
  const router = Router();
  router.use(authRoutes(tokens), publicMediaRoutes(), publicRescueTagRoutes(events, tokens));
  router.use(authenticate(tokens));
  router.use(
    mediaRoutes(),
    userRoutes(),
    petRoutes(),
    ownerRescueTagRoutes(),
    postRoutes(events),
    medicalRoutes(),
    sosRoutes(events),
    chatRoutes(events),
    searchRoutes(),
    notificationRoutes(events),
  );
  return router;
}
