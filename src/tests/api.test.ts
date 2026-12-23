import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../app.js";
import { createTokenService } from "../services/token.service.js";
import { userRepository } from "../repositories/user.repository.js";
import { userService } from "../services/user.service.js";
import { petRepository } from "../repositories/pet.repository.js";
import {
  postRepository,
  togglePostLike,
  toggleCommentLike,
  deleteOwnedComment,
  createPostComment,
} from "../repositories/post.repository.js";
import { postService } from "../services/post.service.js";
import { medicalRepository } from "../repositories/medical.repository.js";
import { medicalService } from "../services/medical.service.js";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  activityNotificationWhere,
  notificationRepository,
} from "../repositories/notification.repository.js";
import { followRepository } from "../repositories/follow.repository.js";
import { sosRepository } from "../repositories/sos.repository.js";
import { createSosSighting } from "../repositories/sos.repository.js";
import { chatRepository } from "../repositories/chat.repository.js";
import { findOrCreateDirectRoom } from "../repositories/chat.repository.js";
import { createChatService } from "../services/chat.service.js";
import { searchRepository } from "../repositories/search.repository.js";
import { mediaUrl } from "../schemas/common.schema.js";
import type { FeedInput } from "../schemas/post.schema.js";
import { postSchema } from "../schemas/post.schema.js";
import { socketMessageSchema } from "../schemas/chat.schema.js";
import { Prisma } from "@prisma/client";
import { withSerializableRetry } from "../shared/prisma-retry.js";
import { HttpError } from "../shared/http-error.js";
import type { AppConfig } from "../config/environment.js";

const config: AppConfig = {
  jwtSecret: "contract-access-secret-at-least-32-characters",
  refreshSecret: "contract-refresh-secret-at-least-32-characters",
  port: 0,
  trustProxy: false,
  corsOrigins: "https://petie.example",
  allowLocalhost: true,
};

test("stories require media and a tagged pet while posts remain separate", () => {
  assert.equal(postSchema.safeParse({ caption: "hello" }).success, true);
  assert.equal(postSchema.safeParse({ isStory: true, caption: "hello" }).success, false);
  assert.equal(postSchema.safeParse({ isStory: true, mediaUrls: ["https://example.com/cat.jpg"] }).success, false);
  assert.equal(postSchema.safeParse({ isStory: true, petIds: ["pet-1"] }).success, false);
  assert.equal(postSchema.safeParse({ isStory: true, petIds: ["pet-1"], mediaUrls: ["https://example.com/cat.jpg"] }).success, true);
});

test("HTTP contracts remain compatible after separating backend layers", async (t) => {
  const tokens = createTokenService(config);
  const notificationChanges: string[] = [];
  const server = createServer(
    createApp(config, tokens, {
      broadcast() {},
      message() {},
      notificationChanged(userId) {
        notificationChanges.push(userId);
      },
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const token = tokens.issue("contract-user").accessToken;
  const headers = { "content-type": "application/json", Authorization: "Bearer " + token };
  const request = (url: string, method = "GET", body?: unknown, authenticated = true) =>
    fetch(base + url, {
      method,
      headers: authenticated ? headers : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  try {
    await t.test("health and CORS preflight stay public", async () => {
      assert.deepEqual(await (await request("/health", "GET", undefined, false)).json(), {
        ok: true,
      });
      const preflight = await fetch(base + "/api/v1/auth/register", {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:49961", "Access-Control-Request-Method": "POST" },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:49961");
    });
    await t.test("all private feature routes still require authentication", async () => {
      for (const [method, path] of [
        ["GET", "/pets"],
        ["GET", "/posts"],
        ["GET", "/medical"],
        ["GET", "/sos/nearby"],
        ["GET", "/chat/rooms"],
        ["POST", "/media"],
        ["POST", "/media/private"],
        ["GET", "/media/private/12345678-1234-4123-8123-123456789abc.jpg"],
        ["PUT", "/users/location"],
      ])
        assert.equal((await request("/api/v1" + path, method, undefined, false)).status, 401, path);
      assert.equal(
        (await request("/api/v1/media/s3/invalid-file", "GET", undefined, false)).status,
        404,
      );
    });
    await t.test("register, login and refresh retain their response shape", async () => {
      let passwordHash = "";
      const user = { id: "contract-user", fullName: "Petie Test", avatarUrl: null };
      mock.method(userRepository, "create", async (_email: string, hash: string) => {
        passwordHash = hash;
        return user;
      });
      mock.method(userRepository, "byEmail", async () => ({
        ...user,
        email: "test@example.invalid",
        passwordHash,
      }));
      mock.method(userRepository, "byId", async () => user);
      const invalid = await request(
        "/api/v1/auth/register",
        "POST",
        { email: "invalid", password: "x" },
        false,
      );
      assert.equal(invalid.status, 400);
      const registered = await request(
        "/api/v1/auth/register",
        "POST",
        { email: "test@example.invalid", password: "test-password-123", fullName: "Petie Test" },
        false,
      );
      assert.equal(registered.status, 201);
      const session = await registered.json();
      assert.deepEqual(session.user, user);
      assert.ok(session.accessToken && session.refreshToken);
      assert.notEqual(passwordHash, "test-password-123");
      const login = await request(
        "/api/v1/auth/login",
        "POST",
        { email: "test@example.invalid", password: "test-password-123" },
        false,
      );
      assert.equal(login.status, 200);
      assert.equal((await login.json()).user.id, user.id);
      assert.equal(
        (
          await request(
            "/api/v1/auth/refresh",
            "POST",
            { refreshToken: session.refreshToken },
            false,
          )
        ).status,
        200,
      );
      assert.equal(
        (await request("/api/v1/auth/refresh", "POST", { refreshToken: "invalid" }, false)).status,
        401,
      );
    });
    await t.test("feed pagination and pet/medical lists keep their JSON envelopes", async () => {
      mock.method(petRepository, "list", async () => []);
      mock.method(medicalRepository, "forOwner", async () => []);
      let feedPosts: Awaited<ReturnType<typeof postRepository.feed>>["posts"] = [];
      let requestedVideoOnly = false;
      let requestedStoriesOnly = false;
      mock.method(postRepository, "feed", async (_userId: string, query: FeedInput) => {
        requestedVideoOnly = query.videoOnly === true;
        requestedStoriesOnly = query.storiesOnly === true;
        return { posts: feedPosts, total: feedPosts.length };
      });
      assert.deepEqual(await (await request("/api/v1/pets")).json(), []);
      assert.deepEqual(await (await request("/api/v1/medical")).json(), []);
      assert.deepEqual(await (await request("/api/v1/posts?page=2&limit=5")).json(), {
        items: [],
        page: 2,
        total: 0,
      });
      await request("/api/v1/posts?page=1&limit=20&videoOnly=true");
      assert.equal(requestedVideoOnly, true);
      await request("/api/v1/posts?page=1&limit=50&storiesOnly=true");
      assert.equal(requestedStoriesOnly, true);
      feedPosts = [
        {
          id: "post-1",
          likes: [],
          comments: [
            { id: "newer", likes: [], _count: { likes: 2 } },
            { id: "older", likes: [], _count: { likes: 1 } },
          ],
        },
      ] as unknown as typeof feedPosts;
      const feed = (await (await request("/api/v1/posts")).json()) as {
        items: { comments: { id: string; likeCount: number }[] }[];
      };
      assert.deepEqual(
        feed.items[0].comments.map((comment) => comment.id),
        ["older", "newer"],
      );
      assert.deepEqual(
        feed.items[0].comments.map((comment) => comment.likeCount),
        [1, 2],
      );
    });
    await t.test("post details show the same like and comment state as the feed", async () => {
      let found = true;
      mock.method(postRepository, "detail", async (postId: string, userId: string) => {
        assert.equal(postId, "post-1");
        assert.equal(userId, "contract-user");
        return found
          ? ({
              id: postId,
              likes: [{ userId }],
              comments: [
                { id: "newer", likes: [], _count: { likes: 1 } },
                { id: "older", likes: [{ userId }], _count: { likes: 2 } },
              ],
            } as unknown as Awaited<ReturnType<typeof postRepository.detail>>)
          : null;
      });
      const path = "/api/v1/posts/post-1";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      const response = await request(path);
      assert.equal(response.status, 200);
      const post = (await response.json()) as {
        liked: boolean;
        comments: { id: string; likedByMe: boolean; likeCount: number }[];
      };
      assert.equal(post.liked, true);
      assert.deepEqual(post.comments, [
        { id: "older", likedByMe: true, likeCount: 2 },
        { id: "newer", likedByMe: false, likeCount: 1 },
      ]);
      found = false;
      assert.equal((await request(path)).status, 404);
    });
    await t.test("saved posts require authentication and keep a per-user list", async () => {
      let saved = false;
      mock.method(postRepository, "savedIds", async (userId: string) => {
        assert.equal(userId, "contract-user");
        return saved ? ["post-1"] : [];
      });
      mock.method(postRepository, "save", async (postId: string, userId: string) => {
        assert.equal(postId, "post-1");
        assert.equal(userId, "contract-user");
        saved = true;
        return { saved: true };
      });
      mock.method(postRepository, "unsave", async (postId: string, userId: string) => {
        assert.equal(postId, "post-1");
        assert.equal(userId, "contract-user");
        saved = false;
        return { saved: false };
      });
      const path = "/api/v1/posts/post-1/save";
      assert.equal((await request("/api/v1/posts/saved", "GET", undefined, false)).status, 401);
      assert.equal((await request(path, "PUT", undefined, false)).status, 401);
      assert.deepEqual(await (await request("/api/v1/posts/saved")).json(), []);
      assert.deepEqual(await (await request(path, "PUT")).json(), { saved: true });
      assert.deepEqual(await (await request("/api/v1/posts/saved")).json(), ["post-1"]);
      assert.deepEqual(await (await request(path, "DELETE")).json(), { saved: false });
      assert.deepEqual(await (await request("/api/v1/posts/saved")).json(), []);
    });
    await t.test("notifications are scoped to the authenticated user", async () => {
      assert.deepEqual(activityNotificationWhere("contract-user"), {
        userId: "contract-user",
        kind: { not: "CHAT_MESSAGE" },
      });
      mock.method(notificationRepository, "list", async (userId: string) => {
        assert.equal(userId, "contract-user");
        return [{ id: "notification-1", userId, readAt: null }];
      });
      mock.method(notificationRepository, "markRead", async (id: string, userId: string) => {
        assert.equal(userId, "contract-user");
        return { ok: id === "notification-1" };
      });
      assert.equal((await request("/api/v1/notifications", "GET", undefined, false)).status, 401);
      const list = await request("/api/v1/notifications");
      assert.equal(list.status, 200);
      assert.equal(((await list.json()) as Array<{ id: string }>)[0].id, "notification-1");
      assert.deepEqual(
        await (await request("/api/v1/notifications/notification-1/read", "PUT")).json(),
        { ok: true },
      );
      assert.deepEqual(notificationChanges, ["contract-user"]);
      assert.deepEqual(
        await (await request("/api/v1/notifications/notification-2/read", "PUT")).json(),
        { ok: false },
      );
      assert.deepEqual(notificationChanges, ["contract-user"]);
    });
    await t.test("notification pages validate limits and forward cursors", async () => {
      let limit = 0;
      let cursor: string | undefined;
      mock.method(
        notificationRepository,
        "page",
        async (userId: string, page: { limit: number; cursor?: string }) => {
          assert.equal(userId, "contract-user");
          limit = page.limit;
          cursor = page.cursor;
          return { items: [{ id: "notification-1" }], nextCursor: "notification-1" } as Awaited<
            ReturnType<typeof notificationRepository.page>
          >;
        },
      );
      const path = "/api/v1/notifications/page";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.equal((await request(`${path}?limit=0`)).status, 400);
      assert.equal((await request(`${path}?limit=101`)).status, 400);
      const response = await request(`${path}?limit=10&cursor=notification-2`);
      assert.equal(response.status, 200);
      assert.equal(limit, 10);
      assert.equal(cursor, "notification-2");
      assert.deepEqual(await response.json(), {
        items: [{ id: "notification-1" }],
        nextCursor: "notification-1",
      });
    });
    await t.test("unread notification count is scoped to the user", async () => {
      mock.method(notificationRepository, "countUnread", async (userId: string) => {
        assert.equal(userId, "contract-user");
        return 75;
      });
      const path = "/api/v1/notifications/unread-count";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.deepEqual(await (await request(path)).json(), { count: 75 });
    });
    await t.test("profile accepts avatar-only updates and rejects empty patches", async () => {
      let updated: Record<string, unknown> | undefined;
      mock.method(
        userService,
        "updateProfile",
        async (_id: string, profile: Record<string, unknown>) => {
          updated = profile;
          return { id: "contract-user", fullName: "Petie Test", avatarUrl: profile.avatarUrl };
        },
      );
      const avatarUrl = "https://petie.example/avatar.jpg";
      const response = await request("/api/v1/users/me", "PATCH", { avatarUrl });
      assert.equal(response.status, 200);
      assert.deepEqual(updated, { avatarUrl });
      assert.equal((await response.json()).avatarUrl, avatarUrl);
      assert.equal((await request("/api/v1/users/me", "PATCH", {})).status, 400);
      assert.equal((await request("/api/v1/users/me", "PATCH", { fullName: "" })).status, 400);
      assert.equal(
        (await request("/api/v1/users/me", "PATCH", { avatarUrl: "javascript:alert(1)" })).status,
        400,
      );
      assert.equal((await request("/api/v1/users/me", "PATCH", { avatarUrl: "" })).status, 200);
    });
    await t.test("own profile reports complete post and pet counts", async () => {
      mock.method(userRepository, "me", async () => ({
        id: "contract-user",
        fullName: "Petie Test",
        avatarUrl: null,
        _count: { posts: 42, pets: 3 },
        posts: [{ id: "recent-post", caption: "Bé mèo", mediaUrls: [] }],
      }));
      const response = await request("/api/v1/users/me");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        id: "contract-user",
        fullName: "Petie Test",
        avatarUrl: null,
        postCount: 42,
        petCount: 3,
        posts: [{ id: "recent-post", caption: "Bé mèo", mediaUrls: [] }],
      });
    });
    await t.test("public profile contains safe posts and pet summaries", async () => {
      let profile: Record<string, unknown> | null = {
        id: "friend-1",
        fullName: "Mai Anh",
        avatarUrl: null,
        posts: [{ id: "post-1", caption: "Milo" }],
        pets: [{ id: "pet-1", name: "Milo" }],
        _count: { posts: 3, pets: 1 },
      };
      mock.method(
        userRepository,
        "profile",
        async () => profile as Awaited<ReturnType<typeof userRepository.profile>>,
      );
      const path = "/api/v1/users/friend-1/profile";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      const response = await request(path);
      assert.equal(response.status, 200);
      const result = (await response.json()) as Record<string, unknown>;
      assert.equal(result.postCount, 3);
      assert.equal(result.petCount, 1);
      assert.equal("_count" in result, false);
      assert.equal("email" in result, false);
      profile = null;
      assert.equal((await request(path)).status, 404);
    });
    await t.test("follow endpoints require login and target a different account", async () => {
      let exists = true;
      let following = false;
      mock.method(userRepository, "exists", async () => (exists ? { id: "friend-1" } : null));
      mock.method(followRepository, "state", async (_viewerId: string, targetId: string) => {
        assert.ok(["friend-1", "contract-user"].includes(targetId));
        return {
          followerCount: following ? 1 : 0,
          followingCount: 0,
          isFollowing: targetId === "friend-1" && following,
        };
      });
      mock.method(followRepository, "follow", async (viewerId: string, targetId: string) => {
        assert.equal(viewerId, "contract-user");
        assert.equal(targetId, "friend-1");
        following = true;
        return {} as Awaited<ReturnType<typeof followRepository.follow>>;
      });
      mock.method(followRepository, "unfollow", async () => {
        following = false;
        return { count: 1 };
      });
      const path = "/api/v1/users/friend-1/follow";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.equal((await request(path, "PUT", undefined, false)).status, 401);
      assert.deepEqual(await (await request(path)).json(), {
        followerCount: 0,
        followingCount: 0,
        isFollowing: false,
      });
      assert.equal((await (await request(path, "PUT")).json()).isFollowing, true);
      assert.equal((await (await request(path, "DELETE")).json()).isFollowing, false);
      assert.equal((await request("/api/v1/users/contract-user/follow", "PUT")).status, 400);
      assert.equal((await request("/api/v1/users/contract-user/follow")).status, 200);
      exists = false;
      assert.equal((await request(path, "PUT")).status, 404);
    });
    await t.test("suggestions expose only public account fields", async () => {
      mock.method(userRepository, "suggested", async (viewerId: string) => {
        assert.equal(viewerId, "contract-user");
        return [{ id: "friend-1", fullName: "Mai Anh", avatarUrl: null }];
      });
      const path = "/api/v1/users/suggested";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), [
        { id: "friend-1", fullName: "Mai Anh", avatarUrl: null },
      ]);
    });
    await t.test("public profile posts can be paged without exposing private fields", async () => {
      let ownerExists = true;
      let page = 0;
      let limit = 0;
      mock.method(userRepository, "exists", async () => (ownerExists ? { id: "friend-1" } : null));
      mock.method(
        userRepository,
        "posts",
        async (_id: string, query: { page: number; limit: number }) => {
          page = query.page;
          limit = query.limit;
          return {
            items: [
              {
                id: "post-2",
                originalPostId: null,
                originalPost: null,
                caption: "Milo",
                mediaUrls: [],
                likeCount: 4,
                commentCount: 2,
                createdAt: new Date("2026-12-20T00:00:00Z"),
              },
            ],
            total: 31,
          } as Awaited<ReturnType<typeof userRepository.posts>>;
        },
      );
      const path = "/api/v1/users/friend-1/posts?page=2&limit=20";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.deepEqual({ page, limit }, { page: 2, limit: 20 });
      const result = (await response.json()) as {
        items: Record<string, unknown>[];
        page: number;
        total: number;
      };
      assert.equal(result.total, 31);
      assert.equal(result.items[0].id, "post-2");
      assert.equal("authorId" in result.items[0], false);
      assert.equal((await request("/api/v1/users/friend-1/posts?page=0")).status, 400);
      ownerExists = false;
      assert.equal((await request(path)).status, 404);
    });
    await t.test("public profile pets can be paged", async () => {
      let ownerExists = true;
      let requestedPage = 0;
      mock.method(userRepository, "exists", async () => (ownerExists ? { id: "friend-1" } : null));
      mock.method(userRepository, "pets", async (_id: string, query: { page: number }) => {
        requestedPage = query.page;
        return {
          items: [{ id: "pet-21", name: "Luna", species: "CAT", avatarUrl: null }],
          total: 21,
        } as Awaited<ReturnType<typeof userRepository.pets>>;
      });
      const path = "/api/v1/users/friend-1/pets?page=2";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.equal(requestedPage, 2);
      const result = (await response.json()) as { items: { name: string }[]; total: number };
      assert.equal(result.items[0].name, "Luna");
      assert.equal(result.total, 21);
      assert.equal((await request("/api/v1/users/friend-1/pets?limit=51")).status, 400);
      ownerExists = false;
      assert.equal((await request(path)).status, 404);
    });
    await t.test("editing a post cannot remove its last content", async () => {
      let existing = { caption: "Bài viết", mediaUrls: [] as string[] };
      let updates = 0;
      mock.method(
        postRepository,
        "owned",
        async () => existing as Awaited<ReturnType<typeof postRepository.owned>>,
      );
      mock.method(postRepository, "update", async (_id: string, data: Record<string, unknown>) => {
        updates++;
        return { ...existing, ...data };
      });
      const path = "/api/v1/posts/own-post";
      assert.equal((await request(path, "PATCH", { caption: "" })).status, 400);
      assert.equal(updates, 0);
      existing = { caption: "", mediaUrls: ["https://petie.example/pet.jpg"] };
      assert.equal((await request(path, "PATCH", { caption: "" })).status, 200);
      assert.equal(updates, 1);
      existing = { caption: "Bài viết", mediaUrls: ["https://petie.example/pet.jpg"] };
      assert.equal((await request(path, "PATCH", { mediaUrls: [] })).status, 200);
      existing = { caption: "", mediaUrls: [] };
      assert.equal((await request(path, "PATCH", { mediaUrls: [] })).status, 400);
      assert.equal(updates, 2);
      existing = { caption: "Bài viết", mediaUrls: [] };
      mock.method(
        petRepository,
        "owned",
        async (id: string) =>
          (id === "pet-1" ? { id } : null) as Awaited<ReturnType<typeof petRepository.owned>>,
      );
      assert.equal((await request(path, "PATCH", { petIds: ["pet-1", "pet-1"] })).status, 200);
      assert.equal(updates, 3);
      assert.equal((await request(path, "PATCH", { petIds: ["foreign-pet"] })).status, 404);
      assert.equal(updates, 3);
    });
    await t.test("inbox orders conversations by recent activity", async () => {
      const member = (userId: string, fullName: string, avatarUrl: string | null = null) => ({
        userId,
        user: { fullName, avatarUrl },
      });
      mock.method(
        chatRepository,
        "rooms",
        async () =>
          [
            {
              id: "older",
              createdAt: new Date("2026-12-01T00:00:00Z"),
              members: [member("contract-user", "Bạn"), member("friend-1", "Mai")],
              messages: [{ content: "Tin cũ", createdAt: new Date("2026-12-02T00:00:00Z") }],
            },
            {
              id: "newer",
              createdAt: new Date("2026-12-01T00:00:00Z"),
              members: [
                member("contract-user", "Bạn"),
                member("friend-2", "Lan", "https://petie.example/lan.jpg"),
              ],
              messages: [
                {
                  content: "Tin mới",
                  senderId: "contract-user",
                  createdAt: new Date("2026-12-03T00:00:00Z"),
                },
              ],
            },
            {
              id: "video",
              createdAt: new Date("2026-12-01T00:00:00Z"),
              members: [member("contract-user", "Bạn"), member("friend-3", "Bình")],
              messages: [
                {
                  content: "",
                  senderId: "friend-3",
                  mediaUrl: "https://petie.example/video.mp4?download=1",
                  createdAt: new Date("2026-12-04T00:00:00Z"),
                },
              ],
            },
          ] as Awaited<ReturnType<typeof chatRepository.rooms>>,
      );
      mock.method(chatRepository, "unreadCounts", async () => [
        { roomId: "video", unreadCount: 2 },
      ]);
      const response = await request("/api/v1/chat/rooms");
      assert.equal(response.status, 200);
      const rooms = (await response.json()) as {
        id: string;
        avatarUrl: string | null;
        lastMessage: string;
        lastMessageSenderId: string | null;
        unreadCount: number;
      }[];
      assert.deepEqual(
        rooms.map((room) => room.id),
        ["video", "newer", "older"],
      );
      assert.equal(rooms[0].lastMessage, "Đã gửi video");
      assert.equal(rooms[0].unreadCount, 2);
      assert.equal(rooms[1].unreadCount, 0);
      assert.equal(rooms[1].avatarUrl, "https://petie.example/lan.jpg");
      assert.equal(rooms[0].lastMessageSenderId, "friend-3");
      assert.equal(rooms[1].lastMessageSenderId, "contract-user");
    });
    await t.test("marking chat as read requires login and room membership", async () => {
      let allowed = true;
      mock.method(chatRepository, "markRead", async () => {
        if (!allowed) throw new HttpError(403, "Bạn không thuộc cuộc trò chuyện");
        return { readAt: new Date("2026-12-20T00:00:00Z") };
      });
      const path = "/api/v1/chat/rooms/room-1/read";
      assert.equal((await request(path, "PUT", undefined, false)).status, 401);
      const response = await request(path, "PUT");
      assert.equal(response.status, 200);
      assert.equal((await response.json()).readAt, "2026-12-20T00:00:00.000Z");
      allowed = false;
      assert.equal((await request(path, "PUT")).status, 403);
    });
    await t.test("starting a chat requires a real recipient", async () => {
      mock.method(userRepository, "exists", async () => null);
      assert.equal((await request("/api/v1/chat/rooms", "POST", { userId: "" })).status, 400);
      assert.equal(
        (await request("/api/v1/chat/rooms", "POST", { userId: "missing-user" })).status,
        404,
      );
    });
    await t.test("ownership and chat membership checks still reject other users", async () => {
      mock.method(petRepository, "owned", async () => null);
      mock.method(sosRepository, "owned", async () => null);
      mock.method(chatRepository, "membership", async () => null);
      assert.equal((await request("/api/v1/pets/other-pet", "PUT", { weightKg: 4 })).status, 404);
      assert.equal((await request("/api/v1/pets/other-pet/medical")).status, 404);
      assert.equal(
        (await request("/api/v1/sos/other-alert/resolve", "PATCH", { status: "FOUND" })).status,
        404,
      );
      assert.equal((await request("/api/v1/chat/rooms/other-room/messages")).status, 403);
      assert.equal(
        (await request("/api/v1/chat/rooms", "POST", { userId: "contract-user" })).status,
        400,
      );
    });
    await t.test(
      "SOS sighting routes validate coordinates and protect owner-only reports",
      async () => {
        mock.method(
          sosRepository,
          "sightingCreate",
          async (_sosId: string, userId: string, input: { latitude: number }) => ({
            id: "sighting-1",
            reporterId: userId,
            latitude: input.latitude,
          }),
        );
        const path = "/api/v1/sos/alert-1/sightings";
        const body = { latitude: 10.7, longitude: 106.6, note: "Đã thấy bé" };
        assert.equal((await request(path, "POST", body, false)).status, 401);
        assert.equal((await request(path, "POST", { ...body, latitude: 999 })).status, 400);
        const response = await request(path, "POST", body);
        assert.equal(response.status, 201);
        assert.equal(
          ((await response.json()) as { reporterId: string }).reporterId,
          "contract-user",
        );
        assert.equal((await request(path)).status, 404);
      },
    );
    await t.test("SOS notification target is visible only to its owner", async () => {
      let owner = false;
      mock.method(sosRepository, "ownedDetail", async (id: string, userId: string) => {
        assert.equal(id, "alert-1");
        assert.equal(userId, "contract-user");
        return (
          owner ? { id, authorId: userId, lostLatitude: 10.787, pet: { name: "Milo" } } : null
        ) as Awaited<ReturnType<typeof sosRepository.ownedDetail>>;
      });
      const path = "/api/v1/sos/alert-1";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.equal((await request(path)).status, 404);
      owner = true;
      const response = await request(path);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        id: "alert-1",
        authorId: "contract-user",
        lostLatitude: 10.787,
        pet: { name: "Milo" },
      });
    });
    await t.test("medical edits and deletes validate input and ownership", async () => {
      let owned = false;
      let updatedTitle = "";
      let clearedReminder = false;
      let deleted = false;
      const legacy = "https://example.invalid/old-medical.jpg";
      mock.method(medicalRepository, "owned", async () =>
        owned ? { id: "log-1", attachmentUrls: [legacy] } : null,
      );
      mock.method(
        medicalRepository,
        "update",
        async (_id: string, data: { title?: string; nextDueDate?: Date | null }) => {
          updatedTitle = data.title ?? "";
          clearedReminder = data.nextDueDate === null;
          return { id: "log-1", ...data };
        },
      );
      mock.method(medicalRepository, "delete", async () => {
        deleted = true;
        return { id: "log-1" };
      });
      const path = "/api/v1/medical/log-1";
      assert.equal((await request(path, "PATCH", { title: "Mới" }, false)).status, 401);
      assert.equal((await request(path, "PATCH", {})).status, 400);
      assert.equal((await request(path, "PATCH", { title: "Mới" })).status, 404);
      assert.equal((await request(path, "DELETE")).status, 404);
      owned = true;
      assert.equal((await request(path, "PATCH", { title: "Mới" })).status, 200);
      assert.equal(updatedTitle, "Mới");
      assert.equal((await request(path, "PATCH", { nextDueDate: null })).status, 200);
      assert.equal(clearedReminder, true);
      assert.equal((await request(path, "PATCH", { attachmentUrls: [legacy] })).status, 200);
      assert.equal(
        (await request(path, "PATCH", { attachmentUrls: ["https://example.invalid/new.jpg"] }))
          .status,
        400,
      );
      const previousPublicUrl = process.env.PUBLIC_URL;
      process.env.PUBLIC_URL = base;
      try {
        const privateUrl = `${base}/api/v1/media/private/12345678-1234-4123-8123-123456789abc.jpg`;
        assert.equal((await request(path, "PATCH", { attachmentUrls: [privateUrl] })).status, 200);
      } finally {
        if (previousPublicUrl === undefined) delete process.env.PUBLIC_URL;
        else process.env.PUBLIC_URL = previousPublicUrl;
      }
      assert.equal((await request(path, "DELETE")).status, 200);
      assert.equal(deleted, true);
    });
    await t.test("message pages keep room membership and cursor state", async () => {
      mock.method(chatRepository, "membership", async () => ({
        roomId: "room-1",
        userId: "contract-user",
      }));
      let limit = 0;
      let cursor: string | undefined;
      mock.method(
        chatRepository,
        "messagePage",
        async (_roomId: string, page: { limit: number; cursor?: string }) => {
          limit = page.limit;
          cursor = page.cursor;
          return {
            items: [{ id: "message-2", content: "Chào" }],
            nextCursor: "message-2",
          } as Awaited<ReturnType<typeof chatRepository.messagePage>>;
        },
      );
      const path = "/api/v1/chat/rooms/room-1/messages/page";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.equal((await request(`${path}?limit=0`)).status, 400);
      const response = await request(`${path}?limit=10&cursor=message-3`);
      assert.equal(response.status, 200);
      assert.equal(limit, 10);
      assert.equal(cursor, "message-3");
      assert.deepEqual(await response.json(), {
        items: [{ id: "message-2", content: "Chào" }],
        nextCursor: "message-2",
      });
    });
    await t.test("invalid media is rejected before any local or S3 write", async () => {
      assert.equal(
        (
          await request("/api/v1/media", "POST", {
            content: Buffer.from("not an image").toString("base64"),
            extension: "png",
          })
        ).status,
        400,
      );
    });
    await t.test("large JSON is accepted only on the media upload route", async () => {
      const content = "A".repeat(1_100_000);
      assert.equal((await request("/api/v1/posts", "POST", { caption: content })).status, 413);
      assert.equal(
        (await request("/api/v1/media", "POST", { content, extension: "jpg" })).status,
        400,
      );
      const malformed = await fetch(base + "/api/v1/posts", {
        method: "POST",
        headers,
        body: "{",
      });
      assert.equal(malformed.status, 400);
    });
    await t.test("new comments include their author and initial like state", async () => {
      mock.method(
        postRepository,
        "comment",
        async (_postId: string, userId: string, input: { content: string; parentId?: string }) => ({
          id: "comment-new",
          postId: "post-1",
          userId,
          content: input.content,
          parentId: input.parentId ?? null,
          createdAt: new Date("2026-12-20T00:00:00Z"),
          user: { id: userId, fullName: "Petie Test", avatarUrl: null },
          notificationRecipients: ["post-owner"],
        }),
      );
      const path = "/api/v1/posts/post-1/comments";
      assert.equal((await request(path, "POST", { content: "Chào" }, false)).status, 401);
      const response = await request(path, "POST", { content: "  Chào Milo  " });
      assert.equal(response.status, 201);
      const comment = (await response.json()) as {
        content: string;
        user: { fullName: string };
        likeCount: number;
        likedByMe: boolean;
      };
      assert.equal(comment.content, "Chào Milo");
      assert.equal(comment.user.fullName, "Petie Test");
      assert.equal(comment.likeCount, 0);
      assert.equal(comment.likedByMe, false);
      assert.equal("notificationRecipients" in comment, false);
      assert.ok(notificationChanges.includes("post-owner"));
      assert.equal(
        (await request(path, "POST", { content: "Hi", parentId: "invalid" })).status,
        400,
      );
      const reply = await request(path, "POST", {
        content: "Trả lời",
        parentId: "11111111-1111-4111-8111-111111111111",
      });
      assert.equal(reply.status, 201);
      assert.equal(
        ((await reply.json()) as { parentId: string }).parentId,
        "11111111-1111-4111-8111-111111111111",
      );
    });
    await t.test("comment likes require login and return persisted state", async () => {
      mock.method(postRepository, "toggleCommentLike", async () => ({
        liked: true,
        likeCount: 2,
        notificationRecipients: ["comment-owner"],
      }));
      const path = "/api/v1/posts/post-1/comments/comment-1/like";
      assert.equal((await request(path, "POST", undefined, false)).status, 401);
      const response = await request(path, "POST");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { liked: true, likeCount: 2 });
      assert.ok(notificationChanges.includes("comment-owner"));
    });
    await t.test("post likes notify the author without changing the response", async () => {
      mock.method(postRepository, "toggleLike", async () => ({
        liked: true,
        likeCount: 5,
        notificationRecipients: ["post-owner"],
      }));
      const response = await request("/api/v1/posts/post-1/like", "POST");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { liked: true, likeCount: 5 });
      assert.ok(notificationChanges.includes("post-owner"));
    });
    await t.test("exhausted like write conflicts ask the client to retry", async () => {
      mock.method(postService, "toggleLike", async () => {
        throw new Prisma.PrismaClientKnownRequestError("Write conflict", {
          code: "P2034",
          clientVersion: "6.19.0",
        });
      });
      const response = await request("/api/v1/posts/post-1/like", "POST");
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "1");
    });
    await t.test("missing post writes return not found", async () => {
      mock.method(postService, "toggleLike", async () => {
        throw new Prisma.PrismaClientKnownRequestError("Record not found", {
          code: "P2025",
          clientVersion: "6.19.0",
        });
      });
      const response = await request("/api/v1/posts/missing/like", "POST");
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { message: "Không tìm thấy dữ liệu" });
    });
    await t.test("comments endpoint validates pagination and returns like state", async () => {
      let limit = 0;
      let cursor: string | undefined;
      mock.method(
        postRepository,
        "comments",
        async (_postId: string, _userId: string, page: { limit: number; cursor?: string }) => {
          limit = page.limit;
          cursor = page.cursor;
          return {
            items: [
              {
                id: "comment-2",
                content: "Chào Milo",
                likes: [{ userId: "contract-user" }],
                _count: { likes: 3 },
              },
            ],
            nextCursor: "comment-2",
          } as unknown as Awaited<ReturnType<typeof postRepository.comments>>;
        },
      );
      const path = "/api/v1/posts/post-1/comments";
      assert.equal((await request(path, "GET", undefined, false)).status, 401);
      assert.equal((await request(`${path}?limit=0`)).status, 400);
      const response = await request(`${path}?limit=5&cursor=comment-3`);
      assert.equal(response.status, 200);
      assert.equal(limit, 5);
      assert.equal(cursor, "comment-3");
      assert.deepEqual(await response.json(), {
        items: [{ id: "comment-2", content: "Chào Milo", likedByMe: true, likeCount: 3 }],
        nextCursor: "comment-2",
      });
    });
    await t.test("deleting a comment requires login and passes its owner", async () => {
      let deleted: string[] | undefined;
      mock.method(
        postRepository,
        "deleteComment",
        async (postId: string, commentId: string, ownerId: string) => {
          deleted = [postId, commentId, ownerId];
        },
      );
      const path = "/api/v1/posts/post-1/comments/comment-1";
      assert.equal((await request(path, "DELETE", undefined, false)).status, 401);
      assert.equal(deleted, undefined);
      assert.equal((await request(path, "DELETE")).status, 204);
      assert.deepEqual(deleted, ["post-1", "comment-1", "contract-user"]);
    });
    await t.test("editing a comment validates text and passes its owner", async () => {
      let edited: string[] | undefined;
      mock.method(
        postRepository,
        "editComment",
        async (postId: string, commentId: string, ownerId: string, content: string) => {
          edited = [postId, commentId, ownerId, content];
          return {
            id: commentId,
            content,
            user: { id: ownerId, fullName: "Petie Test", avatarUrl: null },
            likes: [{ userId: ownerId }],
            _count: { likes: 3 },
          };
        },
      );
      const path = "/api/v1/posts/post-1/comments/comment-1";
      assert.equal((await request(path, "PATCH", { content: "Chào" }, false)).status, 401);
      assert.equal((await request(path, "PATCH", { content: "  " })).status, 400);
      const response = await request(path, "PATCH", { content: "  Chào Milo  " });
      assert.equal(response.status, 200);
      assert.deepEqual(edited, ["post-1", "comment-1", "contract-user", "Chào Milo"]);
      const comment = (await response.json()) as {
        content: string;
        likedByMe: boolean;
        likeCount: number;
        user: { fullName: string };
      };
      assert.equal(comment.content, "Chào Milo");
      assert.equal(comment.likedByMe, true);
      assert.equal(comment.likeCount, 3);
      assert.equal(comment.user.fullName, "Petie Test");
    });
    await t.test("search validates input and returns matching accounts and posts", async () => {
      let query = "";
      let page = 0;
      mock.method(
        searchRepository,
        "users",
        async (input: { q: string; page: number; limit: number }) => {
          query = input.q;
          page = input.page;
          const users = [{ id: "friend-1", fullName: "Mai Anh", avatarUrl: null }];
          return input.limit === 1
            ? [...users, { id: "friend-2", fullName: "Mai Lan", avatarUrl: null }]
            : users;
        },
      );
      mock.method(searchRepository, "posts", async (_userId: string, input: { limit: number }) => {
        const posts = [{ id: "post-1", caption: "Milo", likes: [{ userId: "contract-user" }] }];
        return (
          input.limit === 1 ? [...posts, { id: "post-2", caption: "Luna", likes: [] }] : posts
        ) as Awaited<ReturnType<typeof searchRepository.posts>>;
      });
      assert.equal((await request("/api/v1/search?q=Mai", "GET", undefined, false)).status, 401);
      assert.equal((await request("/api/v1/search?q=M")).status, 400);
      assert.equal((await request("/api/v1/search?q=Mai&limit=21")).status, 400);
      assert.equal((await request("/api/v1/search?q=Mai&page=0")).status, 400);
      const response = await request("/api/v1/search?q=%20Mai%20");
      assert.equal(response.status, 200);
      assert.equal(query, "Mai");
      const results = (await response.json()) as {
        users: { fullName: string }[];
        posts: { liked: boolean }[];
      };
      assert.equal(results.users[0].fullName, "Mai Anh");
      assert.equal(results.posts[0].liked, true);
      const next = await request("/api/v1/search?q=Mai&page=2&limit=1");
      assert.equal(next.status, 200);
      const paged = (await next.json()) as {
        users: unknown[];
        posts: unknown[];
        hasMoreUsers: boolean;
        hasMorePosts: boolean;
        page: number;
      };
      assert.equal(page, 2);
      assert.equal(paged.page, 2);
      assert.equal(paged.users.length, 1);
      assert.equal(paged.posts.length, 1);
      assert.equal(paged.hasMoreUsers, true);
      assert.equal(paged.hasMorePosts, true);
    });
    await t.test("highlight updates reject another pet's posts and accept owned media", async () => {
      mock.method(petRepository, "owned", async () => ({ id: "pet-1" }) as Awaited<ReturnType<typeof petRepository.owned>>);
      mock.method(petRepository, "highlightCandidates", async (_petId: string, _ownerId: string, ids: string[]) =>
        ids.filter((id) => id === "owned-post").map((id) => ({ id })),
      );
      let saved: string[] = [];
      mock.method(petRepository, "update", async (_id: string, data: { highlightPostIds?: string[] }) => {
        saved = data.highlightPostIds ?? [];
        return { id: "pet-1", highlightPostIds: saved } as Awaited<ReturnType<typeof petRepository.update>>;
      });
      const path = "/api/v1/pets/pet-1";
      assert.equal((await request(path, "PUT", { highlightPostIds: ["foreign-post"] })).status, 400);
      assert.deepEqual(saved, []);
      assert.equal((await request(path, "PUT", { highlightPostIds: ["owned-post", "owned-post"] })).status, 200);
      assert.deepEqual(saved, ["owned-post"]);
    });
  } finally {
    mock.restoreAll();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("HTTP media URLs must match the configured origin exactly", () => {
  const previous = process.env.PUBLIC_URL;
  process.env.PUBLIC_URL = "http://petie.example";
  try {
    assert.equal(mediaUrl.safeParse("http://petie.example/uploads/pet.jpg").success, true);
    assert.equal(mediaUrl.safeParse("http://petie.example.evil.test/pet.jpg").success, false);
    assert.equal(mediaUrl.safeParse("https://cdn.example/pet.jpg").success, true);
  } finally {
    if (previous === undefined) delete process.env.PUBLIC_URL;
    else process.env.PUBLIC_URL = previous;
  }
});

test("realtime chat accepts media-only messages with the same validation as HTTP", () => {
  assert.deepEqual(
    socketMessageSchema.parse({ roomId: "room-1", mediaUrl: "https://cdn.example/pet.mp4" }),
    { roomId: "room-1", content: "", mediaUrl: "https://cdn.example/pet.mp4" },
  );
  assert.equal(socketMessageSchema.safeParse({ roomId: "room-1", content: "  " }).success, false);
  assert.equal(socketMessageSchema.safeParse({ roomId: "", content: "Hello" }).success, false);
});

test("serializable writes retry only transaction conflicts", async () => {
  const conflict = new Prisma.PrismaClientKnownRequestError("Write conflict", {
    code: "P2034",
    clientVersion: "6.19.0",
  });
  let attempts = 0;
  const result = await withSerializableRetry(async () => {
    if (++attempts < 3) throw conflict;
    return "saved";
  });
  assert.equal(result, "saved");
  assert.equal(attempts, 3);
  await assert.rejects(
    () =>
      withSerializableRetry(async () => {
        throw new Error("Other error");
      }),
    /Other error/,
  );
});

test("removing medical attachments deletes only unreferenced private objects", async (t) => {
  const previous = {
    region: process.env.AWS_REGION,
    bucket: process.env.AWS_S3_BUCKET_NAME,
    publicUrl: process.env.PUBLIC_URL,
  };
  process.env.AWS_REGION = "ap-southeast-1";
  process.env.AWS_S3_BUCKET_NAME = "petie-test";
  process.env.PUBLIC_URL = "https://petie.example";
  const first = "12345678-1234-4123-8123-123456789abc.jpg";
  const second = "87654321-1234-4123-8123-123456789abc.png";
  const url = (name: string) => `https://petie.example/api/v1/media/private/${name}`;
  const deleted: string[] = [];
  let shared = true;
  t.mock.method(medicalRepository, "owned", async (id: string) => ({
    id,
    attachmentUrls: [url(id === "log-1" ? first : second)],
  }));
  t.mock.method(medicalRepository, "update", async (id: string) => ({ id }));
  t.mock.method(medicalRepository, "delete", async (id: string) => ({ id }));
  t.mock.method(medicalRepository, "attachmentUrlsForOwner", async () =>
    shared ? [{ attachmentUrls: [url(first)] }] : [],
  );
  t.mock.method(
    S3Client.prototype as unknown as { send: (command: unknown) => Promise<unknown> },
    "send",
    async (command: unknown) => {
      assert.ok(command instanceof DeleteObjectCommand);
      deleted.push(command.input.Key ?? "");
      return {};
    },
  );
  try {
    await medicalService.update("log-1", "owner", { attachmentUrls: [] });
    assert.deepEqual(deleted, []);
    shared = false;
    await medicalService.update("log-1", "owner", { attachmentUrls: [] });
    await medicalService.delete("log-2", "owner");
    assert.deepEqual(deleted, [`medical/owner/${first}`, `medical/owner/${second}`]);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      const key = { region: "AWS_REGION", bucket: "AWS_S3_BUCKET_NAME", publicUrl: "PUBLIC_URL" }[
        name as keyof typeof previous
      ];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("post likes return persisted counts without repeating a recent notification", async () => {
  const active = new Set<string>();
  let count = 4;
  const notified: { userId: string; actorId: string; subjectId: string }[] = [];
  const transaction = {
    like: {
      findUnique: async (args: { where: { postId_userId: { userId: string } } }) =>
        active.has(args.where.postId_userId.userId) ? { postId: "post-1" } : null,
      create: async (args: { data: { userId: string } }) => {
        active.add(args.data.userId);
      },
      delete: async (args: { where: { postId_userId: { userId: string } } }) => {
        active.delete(args.where.postId_userId.userId);
      },
    },
    post: {
      update: async (args: { data: { likeCount: { increment?: number; decrement?: number } } }) => {
        count += args.data.likeCount.increment ?? -(args.data.likeCount.decrement ?? 0);
        return { likeCount: count, authorId: "owner" };
      },
    },
    appNotification: {
      findFirst: async (args: {
        where: { userId: string; actorId: string; subjectId: string; createdAt: { gte: Date } };
      }) => {
        assert.ok(args.where.createdAt.gte.getTime() > Date.now() - 25 * 60 * 60 * 1000);
        return notified.find(
          (item) =>
            item.userId === args.where.userId &&
            item.actorId === args.where.actorId &&
            item.subjectId === args.where.subjectId,
        );
      },
      create: async (args: { data: { userId: string; actorId: string; subjectId: string } }) => {
        notified.push({
          userId: args.data.userId,
          actorId: args.data.actorId,
          subjectId: args.data.subjectId,
        });
      },
    },
  };
  assert.deepEqual(
    await togglePostLike(transaction as unknown as Prisma.TransactionClient, "post-1", "user-1"),
    {
      liked: true,
      likeCount: 5,
      notificationRecipients: ["owner"],
    },
  );
  assert.deepEqual(
    await togglePostLike(transaction as unknown as Prisma.TransactionClient, "post-1", "user-1"),
    {
      liked: false,
      likeCount: 4,
      notificationRecipients: [],
    },
  );
  assert.deepEqual(
    await togglePostLike(transaction as unknown as Prisma.TransactionClient, "post-1", "user-1"),
    { liked: true, likeCount: 5, notificationRecipients: [] },
  );
  assert.deepEqual(notified, [{ userId: "owner", actorId: "user-1", subjectId: "post-1" }]);
  assert.deepEqual(
    await togglePostLike(transaction as unknown as Prisma.TransactionClient, "post-1", "owner"),
    { liked: true, likeCount: 6, notificationRecipients: [] },
  );
  assert.equal(notified.length, 1);
});

test("comment likes deduplicate per comment while keeping distinct comments", async () => {
  const active = new Set<string>();
  const notified = new Set<string>();
  const transaction = {
    comment: { findFirst: async () => ({ userId: "comment-owner" }) },
    commentLike: {
      findUnique: async (args: { where: { commentId_userId: { commentId: string } } }) =>
        active.has(args.where.commentId_userId.commentId) ? {} : null,
      create: async (args: { data: { commentId: string } }) => {
        active.add(args.data.commentId);
      },
      delete: async (args: { where: { commentId_userId: { commentId: string } } }) => {
        active.delete(args.where.commentId_userId.commentId);
      },
      count: async (args: { where: { commentId: string } }) =>
        active.has(args.where.commentId) ? 1 : 0,
    },
    appNotification: {
      findFirst: async (args: { where: { subjectId: string } }) =>
        notified.has(args.where.subjectId) ? { id: "old" } : null,
      create: async (args: { data: { subjectId: string } }) => {
        notified.add(args.data.subjectId);
      },
    },
  };
  const tx = transaction as unknown as Prisma.TransactionClient;
  assert.deepEqual(await toggleCommentLike(tx, "post-1", "comment-1", "liker"), {
    liked: true,
    likeCount: 1,
    notificationRecipients: ["comment-owner"],
  });
  assert.deepEqual(await toggleCommentLike(tx, "post-1", "comment-1", "liker"), {
    liked: false,
    likeCount: 0,
    notificationRecipients: [],
  });
  assert.deepEqual(await toggleCommentLike(tx, "post-1", "comment-1", "liker"), {
    liked: true,
    likeCount: 1,
    notificationRecipients: [],
  });
  assert.deepEqual(await toggleCommentLike(tx, "post-1", "comment-2", "liker"), {
    liked: true,
    likeCount: 1,
    notificationRecipients: ["comment-owner"],
  });
  assert.deepEqual([...notified], ["comment-1", "comment-2"]);
});

test("a reply must reference a comment in the same post", async () => {
  let created = false;
  let foundInPost = false;
  const tx = {
    comment: {
      findFirst: async (args: { where: { postId: string } }) =>
        foundInPost && args.where.postId === "post-1"
          ? { id: "parent-1", userId: "parent-owner" }
          : null,
      create: async (args: { data: { parentId?: string } }) => {
        created = true;
        return { id: "reply-1", ...args.data };
      },
    },
    post: { update: async () => ({ authorId: "post-owner" }) },
    appNotification: {
      createMany: async (args: { data: { userId: string }[] }) => {
        notifiedUsers.push(...args.data.map((item) => item.userId));
      },
    },
  };
  const notifiedUsers: string[] = [];
  await assert.rejects(
    createPostComment(tx as unknown as Prisma.TransactionClient, "post-1", "user-1", {
      content: "Trả lời",
      parentId: "parent-1",
    }),
    (error: unknown) => error instanceof HttpError && error.status === 404,
  );
  assert.equal(created, false);
  foundInPost = true;
  const reply = await createPostComment(
    tx as unknown as Prisma.TransactionClient,
    "post-1",
    "user-1",
    {
      content: "Trả lời",
      parentId: "parent-1",
    },
  );
  assert.equal(reply.parentId, "parent-1");
  assert.equal(created, true);
  assert.deepEqual(notifiedUsers, ["post-owner", "parent-owner"]);
  notifiedUsers.length = 0;
  await createPostComment(tx as unknown as Prisma.TransactionClient, "post-1", "post-owner", {
    content: "Bình luận của tôi",
  });
  assert.deepEqual(notifiedUsers, []);
});

test("SOS sighting rejects resolved alerts and reports from their owner", async () => {
  let authorId: string | null = null;
  let created = false;
  let notifiedUser: string | null = null;
  const tx = {
    sosAlert: { findFirst: async () => (authorId == null ? null : { authorId }) },
    sosSighting: {
      create: async () => {
        created = true;
        return { id: "sighting-1" };
      },
    },
    appNotification: {
      create: async (args: { data: { userId: string } }) => {
        notifiedUser = args.data.userId;
      },
    },
  } as unknown as Prisma.TransactionClient;
  const data = { latitude: 10.7, longitude: 106.6, note: "Tôi đã nhìn thấy bé" };
  await assert.rejects(
    createSosSighting(tx, "alert-1", "reporter", data),
    (error: unknown) => error instanceof HttpError && error.status === 404,
  );
  authorId = "reporter";
  await assert.rejects(
    createSosSighting(tx, "alert-1", "reporter", data),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
  assert.equal(created, false);
  authorId = "owner";
  await createSosSighting(tx, "alert-1", "reporter", data);
  assert.equal(created, true);
  assert.equal(notifiedUser, "owner");
});

test("deleting a comment decrements its count only once", async () => {
  let exists = true;
  let commentCount = 3;
  const transaction = {
    comment: {
      deleteMany: async (args: { where: { userId: string } }) => {
        if (!exists || args.where.userId !== "owner") return { count: 0 };
        exists = false;
        return { count: 1 };
      },
    },
    post: {
      update: async () => {
        commentCount--;
        return {};
      },
    },
  } as unknown as Prisma.TransactionClient;
  await assert.rejects(() => deleteOwnedComment(transaction, "post-1", "comment-1", "other"), {
    status: 404,
  });
  assert.equal(commentCount, 3);
  await deleteOwnedComment(transaction, "post-1", "comment-1", "owner");
  assert.equal(commentCount, 2);
  await assert.rejects(() => deleteOwnedComment(transaction, "post-1", "comment-1", "owner"), {
    status: 404,
  });
  assert.equal(commentCount, 2);
});

test("direct chat room lookup reuses the same room for either member order", async () => {
  const rooms: { id: string; members: string[] }[] = [];
  const transaction = {
    chatRoom: {
      findFirst: async (args: { where: { AND: { members: { some: { userId: string } } }[] } }) => {
        const ids = args.where.AND.map((part) => part.members.some.userId);
        return rooms.find((room) => ids.every((id) => room.members.includes(id))) ?? null;
      },
      create: async (args: { data: { members: { create: { userId: string }[] } } }) => {
        const room = {
          id: `room-${rooms.length + 1}`,
          members: args.data.members.create.map((item) => item.userId),
        };
        rooms.push(room);
        return room;
      },
    },
  };
  const tx = transaction as unknown as Prisma.TransactionClient;
  const first = await findOrCreateDirectRoom(tx, "user-1", "user-2");
  const second = await findOrCreateDirectRoom(tx, "user-2", "user-1");
  assert.equal(second.id, first.id);
  assert.equal(rooms.length, 1);
});

test("new messages notify both chat members without a manual room join", async (t) => {
  let members = ["sender", "recipient"];
  let sharedPostId: string | undefined;
  t.mock.method(chatRepository, "postExists", async (id: string) => id === "post-1" ? { id } : null);
  const deliveries: { roomId: string; memberIds: string[] }[] = [];
  t.mock.method(chatRepository, "memberIds", async () => members);
  t.mock.method(
    chatRepository,
    "createMessage",
    async (roomId: string, senderId: string, content: string, _media?: string, _members?: string[], postId?: string) => {
      sharedPostId = postId;
      return { id: "message-1", roomId, senderId, content, postId };
    },
  );
  const service = createChatService({
    broadcast() {},
    notificationChanged() {},
    message(roomId, _payload, memberIds) {
      deliveries.push({ roomId, memberIds });
    },
  });
  await service.send("room-1", "sender", { content: "Hello" });
  assert.deepEqual(deliveries, [{ roomId: "room-1", memberIds: ["sender", "recipient"] }]);
  await service.send("room-1", "sender", { content: "", postId: "post-1" });
  assert.equal(sharedPostId, "post-1");
  await assert.rejects(() => service.send("room-1", "sender", { content: "", postId: "missing" }), { status: 404 });
  members = ["recipient"];
  await assert.rejects(() => service.send("room-1", "sender", { content: "No" }), { status: 403 });
  assert.equal(deliveries.length, 2);
});
