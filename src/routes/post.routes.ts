import { Router } from "express";
import { asyncHandler, userId } from "../shared/http.js";
import {
  feedSchema,
  postSchema,
  postUpdateSchema,
  commentSchema,
  commentsPageSchema,
} from "../schemas/post.schema.js";
import { postService } from "../services/post.service.js";
import type { RealtimeEvents } from "../realtime/events.js";
export function postRoutes(events: RealtimeEvents) {
  const router = Router();
  router.get(
    "/posts/saved",
    asyncHandler(async (req, res) => res.json(await postService.savedIds(userId(req)))),
  );
  router.put(
    "/posts/:postId/save",
    asyncHandler(async (req, res) =>
      res.json(await postService.save(req.params.postId, userId(req))),
    ),
  );
  router.delete(
    "/posts/:postId/save",
    asyncHandler(async (req, res) =>
      res.json(await postService.unsave(req.params.postId, userId(req))),
    ),
  );
  router.get(
    "/posts",
    asyncHandler(async (req, res) =>
      res.json(await postService.feed(userId(req), feedSchema.parse(req.query))),
    ),
  );
  router.get(
    "/posts/:postId",
    asyncHandler(async (req, res) =>
      res.json(await postService.detail(req.params.postId, userId(req))),
    ),
  );
  router.post(
    "/posts",
    asyncHandler(async (req, res) =>
      res.status(201).json(await postService.create(userId(req), postSchema.parse(req.body))),
    ),
  );
  router.post(
    "/posts/:postId/repost",
    asyncHandler(async (req, res) =>
      res.status(201).json(await postService.repost(req.params.postId, userId(req))),
    ),
  );
  router.patch(
    "/posts/:postId",
    asyncHandler(async (req, res) =>
      res.json(
        await postService.update(req.params.postId, userId(req), postUpdateSchema.parse(req.body)),
      ),
    ),
  );
  router.delete(
    "/posts/:postId",
    asyncHandler(async (req, res) => {
      await postService.remove(req.params.postId, userId(req));
      res.status(204).end();
    }),
  );
  router.post(
    "/posts/:postId/like",
    asyncHandler(async (req, res) =>
      res.json(await postService.toggleLike(req.params.postId, userId(req), events)),
    ),
  );
  router.post(
    "/posts/:postId/comments",
    asyncHandler(async (req, res) =>
      res
        .status(201)
        .json(
          await postService.comment(
            req.params.postId,
            userId(req),
            commentSchema.parse(req.body),
            events,
          ),
        ),
    ),
  );
  router.get(
    "/posts/:postId/comments",
    asyncHandler(async (req, res) =>
      res.json(
        await postService.comments(
          req.params.postId,
          userId(req),
          commentsPageSchema.parse(req.query),
        ),
      ),
    ),
  );
  router.delete(
    "/posts/:postId/comments/:commentId",
    asyncHandler(async (req, res) => {
      await postService.deleteComment(req.params.postId, req.params.commentId, userId(req));
      res.status(204).end();
    }),
  );
  router.patch(
    "/posts/:postId/comments/:commentId",
    asyncHandler(async (req, res) =>
      res.json(
        await postService.editComment(
          req.params.postId,
          req.params.commentId,
          userId(req),
          commentSchema.parse(req.body).content,
        ),
      ),
    ),
  );
  router.post(
    "/posts/:postId/comments/:commentId/like",
    asyncHandler(async (req, res) =>
      res.json(
        await postService.toggleCommentLike(
          req.params.postId,
          req.params.commentId,
          userId(req),
          events,
        ),
      ),
    ),
  );
  return router;
}
