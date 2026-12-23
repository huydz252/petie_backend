import { Prisma } from "@prisma/client";
import { db, safeUser } from "./database.js";
import { HttpError } from "../shared/http-error.js";
import { withSerializableRetry } from "../shared/prisma-retry.js";
import type {
  CommentsPageInput,
  FeedInput,
  PostInput,
  PostUpdate,
} from "../schemas/post.schema.js";
const postInclude = {
  author: { select: safeUser },
  taggedPets: { include: { pet: true } },
  sosDetails: {
    select: {
      id: true,
      status: true,
      lastSeenAddress: true,
      rewardAmount: true,
      reportedAt: true,
    },
  },
  originalPost: {
    select: {
      id: true,
      caption: true,
      mediaUrls: true,
      author: { select: safeUser },
    },
  },
  comments: {
    take: 30,
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    include: { user: { select: safeUser } },
  },
};
const viewerPostInclude = (userId: string) => ({
  ...postInclude,
  likes: { where: { userId } },
  comments: {
    ...postInclude.comments,
    include: {
      user: { select: safeUser },
      likes: { where: { userId }, select: { userId: true } },
      _count: { select: { likes: true } },
    },
  },
});
async function notifyLikeOncePerDay(
  tx: Prisma.TransactionClient,
  data: {
    userId: string;
    actorId: string;
    subjectId: string;
    referenceId: string;
    kind: "POST_LIKE" | "COMMENT_LIKE";
    title: string;
    body: string;
  },
) {
  const recent = await tx.appNotification.findFirst({
    where: {
      userId: data.userId,
      actorId: data.actorId,
      subjectId: data.subjectId,
      kind: data.kind,
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (recent) return false;
  await tx.appNotification.create({ data });
  return true;
}
export async function togglePostLike(tx: Prisma.TransactionClient, postId: string, userId: string) {
  const old = await tx.like.findUnique({ where: { postId_userId: { postId, userId } } });
  if (old) await tx.like.delete({ where: { postId_userId: { postId, userId } } });
  else await tx.like.create({ data: { postId, userId } });
  const post = await tx.post.update({
    where: { id: postId },
    data: { likeCount: old ? { decrement: 1 } : { increment: 1 } },
    select: { likeCount: true, authorId: true },
  });
  const notified =
    !old &&
    post.authorId !== userId &&
    (await notifyLikeOncePerDay(tx, {
      userId: post.authorId,
      actorId: userId,
      subjectId: postId,
      kind: "POST_LIKE",
      title: "Bài viết của bạn có lượt thích mới",
      body: "Có người vừa thích bài viết của bạn",
      referenceId: postId,
    }));
  const notificationRecipients = notified ? [post.authorId] : [];
  return { liked: !old, likeCount: post.likeCount, notificationRecipients };
}
export async function toggleCommentLike(
  tx: Prisma.TransactionClient,
  postId: string,
  commentId: string,
  userId: string,
) {
  const comment = await tx.comment.findFirst({ where: { id: commentId, postId } });
  if (!comment) throw new HttpError(404, "Không tìm thấy bình luận");
  const where = { commentId_userId: { commentId, userId } };
  const old = await tx.commentLike.findUnique({ where });
  if (old) await tx.commentLike.delete({ where });
  else await tx.commentLike.create({ data: { commentId, userId } });
  const notified =
    !old &&
    comment.userId !== userId &&
    (await notifyLikeOncePerDay(tx, {
      userId: comment.userId,
      actorId: userId,
      subjectId: commentId,
      kind: "COMMENT_LIKE",
      title: "Bình luận của bạn có lượt thích mới",
      body: "Có người vừa thích bình luận của bạn",
      referenceId: postId,
    }));
  return {
    liked: !old,
    likeCount: await tx.commentLike.count({ where: { commentId } }),
    notificationRecipients: notified ? [comment.userId] : [],
  };
}
export async function deleteOwnedComment(
  tx: Prisma.TransactionClient,
  postId: string,
  commentId: string,
  userId: string,
) {
  const deleted = await tx.comment.deleteMany({ where: { id: commentId, postId, userId } });
  if (deleted.count === 0) throw new HttpError(404, "Không tìm thấy bình luận của bạn");
  await tx.post.update({ where: { id: postId }, data: { commentCount: { decrement: 1 } } });
}
export async function createPostComment(
  tx: Prisma.TransactionClient,
  postId: string,
  userId: string,
  input: { content: string; parentId?: string },
) {
  let replyUserId: string | undefined;
  if (input.parentId) {
    const parent = await tx.comment.findFirst({
      where: { id: input.parentId, postId },
      select: { id: true, userId: true },
    });
    if (!parent) throw new HttpError(404, "Không tìm thấy bình luận được trả lời");
    replyUserId = parent.userId;
  }
  const comment = await tx.comment.create({
    data: { postId, userId, content: input.content, parentId: input.parentId },
    include: { user: { select: safeUser } },
  });
  const post = await tx.post.update({
    where: { id: postId },
    data: { commentCount: { increment: 1 } },
    select: { authorId: true },
  });
  const notificationRecipients = [...new Set([post.authorId, replyUserId])].filter(
    (id): id is string => Boolean(id && id !== userId),
  );
  if (notificationRecipients.length > 0) {
    await tx.appNotification.createMany({
      data: notificationRecipients.map((id) => ({
        userId: id,
        kind: id === replyUserId ? "COMMENT_REPLY" : "POST_COMMENT",
        title:
          id === replyUserId
            ? "Có người trả lời bình luận của bạn"
            : "Bài viết của bạn có bình luận mới",
        body: input.content.slice(0, 140),
        referenceId: postId,
      })),
    });
  }
  return { ...comment, notificationRecipients };
}
export const postRepository = {
  async savedIds(userId: string) {
    const rows = await db.savedPost.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { postId: "desc" }],
      select: { postId: true },
    });
    return rows.map((row) => row.postId);
  },
  async save(postId: string, userId: string) {
    const post = await db.post.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) throw new HttpError(404, "Không tìm thấy bài viết");
    await db.savedPost.upsert({
      where: { userId_postId: { userId, postId } },
      create: { userId, postId },
      update: {},
    });
    return { saved: true };
  },
  async unsave(postId: string, userId: string) {
    await db.savedPost.deleteMany({ where: { userId, postId } });
    return { saved: false };
  },
  async feed(userId: string, q: FeedInput) {
    if (q.storiesOnly) {
      const offset = (q.page - 1) * q.limit;
      const where = Prisma.sql`
        FROM posts p
        WHERE p."createdAt" >= NOW() - INTERVAL '24 hours'
          AND p."isStory" = true
          AND p."createdAt" <= NOW()
          AND cardinality(p."mediaUrls") > 0
          AND EXISTS (
            SELECT 1
            FROM post_pet_tags tag
            INNER JOIN pets pet ON pet.id = tag."petId"
            WHERE tag."postId" = p.id AND pet."ownerId" = ${userId}
          )
      `;
      const [rows, count] = await Promise.all([
        db.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT p.id ${where}
          ORDER BY p."createdAt" DESC, p.id DESC
          LIMIT ${q.limit} OFFSET ${offset}
        `),
        db.$queryRaw<{ total: bigint }[]>(Prisma.sql`
          SELECT COUNT(*) AS total ${where}
        `),
      ]);
      const posts =
        rows.length === 0
          ? []
          : await db.post.findMany({
              where: { id: { in: rows.map((row) => row.id) } },
              include: viewerPostInclude(userId),
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            });
      return { posts, total: Number(count[0]?.total ?? 0n) };
    }
    if (q.videoOnly) {
      const offset = (q.page - 1) * q.limit;
      const [rows, count] = await Promise.all([
        db.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT id FROM posts
          WHERE "isStory" = false AND EXISTS (
            SELECT 1 FROM unnest("mediaUrls") AS media(url)
            WHERE media.url ILIKE '%.mp4%'
          )
          ORDER BY "createdAt" DESC, id DESC
          LIMIT ${q.limit} OFFSET ${offset}
        `),
        db.$queryRaw<{ total: bigint }[]>(Prisma.sql`
          SELECT COUNT(*) AS total FROM posts
          WHERE "isStory" = false AND EXISTS (
            SELECT 1 FROM unnest("mediaUrls") AS media(url)
            WHERE media.url ILIKE '%.mp4%'
          )
        `),
      ]);
      const posts =
        rows.length === 0
          ? []
          : await db.post.findMany({
              where: { id: { in: rows.map((row) => row.id) } },
              include: viewerPostInclude(userId),
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            });
      return { posts, total: Number(count[0]?.total ?? 0n) };
    }
    const where: Prisma.PostWhereInput = {
      isStory: false,
      ...(q.species ? { taggedPets: { some: { pet: { species: q.species } } } } : {}),
      ...(q.mediaOnly ? { mediaUrls: { isEmpty: false } } : {}),
    };
    const posts = await db.post.findMany({
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: viewerPostInclude(userId),
    });
    return { posts, total: await db.post.count({ where }) };
  },
  detail(postId: string, userId: string) {
    return db.post.findUnique({ where: { id: postId }, include: viewerPostInclude(userId) });
  },
  create(authorId: string, input: PostInput) {
    const { petIds, ...data } = input;
    return db.post.create({
      data: {
        ...data,
        authorId,
        taggedPets: { create: [...new Set(petIds)].map((petId) => ({ petId })) },
      },
      include: postInclude,
    });
  },
  async repost(postId: string, userId: string) {
    const original = await db.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!original) throw new HttpError(404, "Không tìm thấy bài viết");
    if (original.authorId === userId) throw new HttpError(400, "Bạn có thể chia sẻ bài viết của mình");
    return db.post.create({
      data: { authorId: userId, originalPostId: original.id, reposterId: userId },
      include: postInclude,
    });
  },
  owned(postId: string, authorId: string) {
    return db.post.findFirst({ where: { id: postId, authorId } });
  },
  update(postId: string, data: PostUpdate) {
    const { petIds, ...fields } = data;
    return db.post.update({
      where: { id: postId },
      data: {
        ...fields,
        ...(petIds === undefined
          ? {}
          : {
              taggedPets: {
                deleteMany: {},
                create: [...new Set(petIds)].map((petId) => ({ petId })),
              },
            }),
      },
      include: postInclude,
    });
  },
  remove(postId: string) {
    return db.post.delete({ where: { id: postId } });
  },
  toggleLike(postId: string, userId: string) {
    return withSerializableRetry(() =>
      db.$transaction((tx) => togglePostLike(tx, postId, userId), {
        isolationLevel: "Serializable",
      }),
    );
  },
  comment(postId: string, userId: string, input: { content: string; parentId?: string }) {
    return db.$transaction((tx) => createPostComment(tx, postId, userId, input));
  },
  async comments(postId: string, userId: string, page: CommentsPageInput) {
    if (page.cursor) {
      const cursor = await db.comment.findFirst({
        where: { id: page.cursor, postId },
        select: { id: true },
      });
      if (!cursor) throw new HttpError(400, "Con trỏ bình luận không hợp lệ");
    }
    const comments = await db.comment.findMany({
      where: { postId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: page.limit + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
      include: {
        user: { select: safeUser },
        likes: { where: { userId }, select: { userId: true } },
        _count: { select: { likes: true } },
      },
    });
    const hasMore = comments.length > page.limit;
    const items = comments.slice(0, page.limit);
    return { items, nextCursor: hasMore ? items.at(-1)!.id : null };
  },
  deleteComment(postId: string, commentId: string, userId: string) {
    return db.$transaction((tx) => deleteOwnedComment(tx, postId, commentId, userId));
  },
  async editComment(postId: string, commentId: string, userId: string, content: string) {
    return db.$transaction(async (tx) => {
      const updated = await tx.comment.updateMany({
        where: { id: commentId, postId, userId },
        data: { content },
      });
      if (updated.count === 0) throw new HttpError(404, "Không tìm thấy bình luận của bạn");
      return tx.comment.findUniqueOrThrow({
        where: { id: commentId },
        include: {
          user: { select: safeUser },
          likes: { where: { userId }, select: { userId: true } },
          _count: { select: { likes: true } },
        },
      });
    });
  },
  toggleCommentLike(postId: string, commentId: string, userId: string) {
    return withSerializableRetry(() =>
      db.$transaction((tx) => toggleCommentLike(tx, postId, commentId, userId), {
        isolationLevel: "Serializable",
      }),
    );
  },
};
