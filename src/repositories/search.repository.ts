import { Prisma } from "@prisma/client";
import { db, safeUser } from "./database.js";
import type { SearchInput } from "../schemas/search.schema.js";

export const searchRepository = {
  users({ q, limit, page }: SearchInput) {
    return db.user.findMany({
      where: { fullName: { contains: q, mode: "insensitive" } },
      select: safeUser,
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit + 1,
    });
  },
  posts(userId: string, { q, limit, page }: SearchInput) {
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
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit + 1,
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
