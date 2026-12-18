import { Prisma } from "@prisma/client";
import { db, safeUser } from "./database.js";
import type { FeedInput, PostInput, PostUpdate } from "../schemas/post.schema.js";
const postInclude = {
  author: { select: safeUser },
  taggedPets: { include: { pet: true } },
  comments: {
    take: 30,
    orderBy: { createdAt: "asc" as const },
    include: { user: { select: safeUser } },
  },
};
export const postRepository = {
  async feed(userId: string, q: FeedInput) {
    const where: Prisma.PostWhereInput = q.species
      ? { taggedPets: { some: { pet: { species: q.species } } } }
      : {};
    const posts = await db.post.findMany({
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      orderBy: { createdAt: "desc" },
      include: { ...postInclude, likes: { where: { userId } } },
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
    return db.post.update({ where: { id: postId }, data, include: postInclude });
  },
  remove(postId: string) {
    return db.post.delete({ where: { id: postId } });
  },
  toggleLike(postId: string, userId: string) {
    return db.$transaction(
      async (tx) => {
        const old = await tx.like.findUnique({ where: { postId_userId: { postId, userId } } });
        if (old) {
          await tx.like.delete({ where: { postId_userId: { postId, userId } } });
          await tx.post.update({ where: { id: postId }, data: { likeCount: { decrement: 1 } } });
        } else {
          await tx.like.create({ data: { postId, userId } });
          await tx.post.update({ where: { id: postId }, data: { likeCount: { increment: 1 } } });
        }
        return { liked: !old };
      },
      { isolationLevel: "Serializable" },
    );
  },
  comment(postId: string, userId: string, content: string) {
    return db.$transaction(async (tx) => {
      const comment = await tx.comment.create({ data: { postId, userId, content } });
      await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });
      return comment;
    });
  },
};
