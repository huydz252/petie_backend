import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import {
  locationSchema,
  fcmSchema,
  profileSchema,
  profilePageSchema,
} from "../schemas/user.schema.js";
import { userService } from "../services/user.service.js";
import { followService } from "../services/follow.service.js";
export function userRoutes() {
  const router = Router();
  router.get(
    "/users/me",
    asyncHandler(async (req, res) => res.json(await userService.me(userId(req)))),
  );
  router.get(
    "/users/suggested",
    asyncHandler(async (req, res) => res.json(await userService.suggested(userId(req)))),
  );
  router.get(
    "/users/:id/profile",
    asyncHandler(async (req, res) => res.json(await userService.profile(req.params.id))),
  );
  router.get(
    "/users/:id/follow",
    asyncHandler(async (req, res) =>
      res.json(await followService.state(userId(req), req.params.id)),
    ),
  );
  router.put(
    "/users/:id/follow",
    asyncHandler(async (req, res) =>
      res.json(await followService.follow(userId(req), req.params.id)),
    ),
  );
  router.delete(
    "/users/:id/follow",
    asyncHandler(async (req, res) =>
      res.json(await followService.unfollow(userId(req), req.params.id)),
    ),
  );
  router.get(
    "/users/:id/posts",
    asyncHandler(async (req, res) =>
      res.json(await userService.posts(req.params.id, profilePageSchema.parse(req.query))),
    ),
  );
  router.get(
    "/users/:id/pets",
    asyncHandler(async (req, res) =>
      res.json(await userService.pets(req.params.id, profilePageSchema.parse(req.query))),
    ),
  );
  router.patch(
    "/users/me",
    asyncHandler(async (req, res) =>
      res.json(await userService.updateProfile(userId(req), profileSchema.parse(req.body))),
    ),
  );
  router.put(
    "/users/location",
    asyncHandler(async (req, res) => {
      await userService.updateLocation(userId(req), locationSchema.parse(req.body));
      res.json({ ok: true });
    }),
  );
  router.put(
    "/users/fcm",
    asyncHandler(async (req, res) => {
      await userService.updateFcm(userId(req), fcmSchema.parse(req.body).fcmToken);
      res.json({ ok: true });
    }),
  );
  return router;
}
