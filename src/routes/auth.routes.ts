import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler } from "../shared/http.js";
import { registerSchema, loginSchema, refreshSchema } from "../schemas/auth.schema.js";
import { createAuthService } from "../services/auth.service.js";
import type { TokenService } from "../services/token.service.js";
export function authRoutes(tokens: TokenService) {
  const router = Router(),
    service = createAuthService(tokens);
  router.post(
    "/auth/register",
    rateLimit({ windowMs: 60000, limit: 10 }),
    asyncHandler(async (req, res) =>
      res.status(201).json(await service.register(registerSchema.parse(req.body))),
    ),
  );
  router.post(
    "/auth/login",
    rateLimit({ windowMs: 60000, limit: 10 }),
    asyncHandler(async (req, res) => res.json(await service.login(loginSchema.parse(req.body)))),
  );
  router.post(
    "/auth/refresh",
    asyncHandler(async (req, res) =>
      res.json(await service.refresh(refreshSchema.parse(req.body).refreshToken)),
    ),
  );
  return router;
}
