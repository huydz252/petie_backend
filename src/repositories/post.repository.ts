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
  comments: {
    take: 30,
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    include: { user: { select: safeUser } },
  },
};
export async function togglePostLike(tx: Prisma.TransactionClient, postId: string, userId: string) {
  const old = await tx.like.findUnique({ where: { postId_userId: { postId, userId } } });
  if (old) await tx.like.delete({ where: { postId_userId: { postId, userId } } });
  else await tx.like.create({ data: { postId, userId } });
  const post = await tx.post.update({
    where: { id: postId },
    data: { likeCount: old ? { decrement: 1 } : { increment: 1 } },
    select: { likeCount: true },
  });
  return { liked: !old, likeCount: post.likeCount };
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
  if (input.parentId) {
    const parent = await tx.comment.findFirst({
      where: { id: input.parentId, postId },
      select: { id: true },
    });
    if (!parent) throw new HttpError(404, "Không tìm thấy bình luận được trả lời");
  }
  const comment = await tx.comment.create({
    data: { postId, userId, content: input.content, parentId: input.parentId },
    include: { user: { select: safeUser } },
  });
  await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });
  return comment;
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
    const where: Prisma.PostWhereInput = q.species
      ? { taggedPets: { some: { pet: { species: q.species } } } }
      : {};
    const posts = await db.post.findMany({
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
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
      },
    });
    return { posts, total: await db.post.count({ where }) };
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
      db.$transaction(
        async (tx) => {
          const comment = await tx.comment.findFirst({ where: { id: commentId, postId } });
          if (!comment) throw new HttpError(404, "Không tìm thấy bình luận");
          const where = { commentId_userId: { commentId, userId } };
          const old = await tx.commentLike.findUnique({ where });
          if (old) await tx.commentLike.delete({ where });
          else await tx.commentLike.create({ data: { commentId, userId } });
          return {
            liked: !old,
            likeCount: await tx.commentLike.count({ where: { commentId } }),
          };
        },
        { isolationLevel: "Serializable" },
      ),
    );
  },
};
