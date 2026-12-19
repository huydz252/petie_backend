import { Prisma } from "@prisma/client";
import { db, safeUser } from "./database.js";
import type { SearchInput } from "../schemas/search.schema.js";

export const searchRepository = {
  users({ q, limit }: SearchInput) {
    return db.user.findMany({
      where: { fullName: { contains: q, mode: "insensitive" } },
      select: safeUser,
      orderBy: { fullName: "asc" },
      take: limit,
    });
  },
  posts(userId: string, { q, limit }: SearchInput) {
    const contains = { contains: q, mode: "insensitive" as const };
    const where: Prisma.PostWhereInput = {
      OR: [
        { caption: contains },
        { author: { fullName: contains } },
        { taggedPets: { some: { pet: { OR: [{ name: contains }, { breed: contains }] } } } },
      ],
    };
    return db.post.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        caption: true,
        mediaUrls: true,
        likeCount: true,
        commentCount: true,
        createdAt: true,
        author: { select: safeUser },
        taggedPets: { include: { pet: true } },
        likes: { where: { userId }, select: { userId: true } },
      },
    });
  },
};
