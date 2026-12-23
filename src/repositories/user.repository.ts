import { db, safeUser } from "./database.js";
import type { LocationInput, ProfileInput, ProfilePageInput } from "../schemas/user.schema.js";
export const userRepository = {
  suggested: (viewerId: string) =>
    db.user.findMany({
      where: {
        id: { not: viewerId },
        followers: { none: { followerId: viewerId } },
      },
      select: safeUser,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
    }),
  create: (email: string, passwordHash: string, fullName: string) =>
    db.user.create({ data: { email, passwordHash, fullName }, select: safeUser }),
  byEmail: (email: string) => db.user.findUnique({ where: { email } }),
  byId: (id: string) => db.user.findUnique({ where: { id } }),
  exists: (id: string) => db.user.findUnique({ where: { id }, select: { id: true } }),
  me: (id: string) =>
    db.user.findUnique({
      where: { id },
      select: {
        ...safeUser,
        _count: { select: { posts: { where: { isStory: false } }, pets: true } },
        posts: {
          where: { isStory: false },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 30,
          select: {
            id: true,
            originalPostId: true,
            originalPost: { select: { id: true, caption: true, mediaUrls: true, author: { select: safeUser } } },
            caption: true,
            mediaUrls: true,
            likeCount: true,
            commentCount: true,
            createdAt: true,
          },
        },
      },
    }),
  profile: (id: string) =>
    db.user.findUnique({
      where: { id },
      select: {
        ...safeUser,
        _count: { select: { posts: { where: { isStory: false } }, pets: true } },
        posts: {
          where: { isStory: false },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 30,
          select: {
            id: true,
            originalPostId: true,
            originalPost: { select: { id: true, caption: true, mediaUrls: true, author: { select: safeUser } } },
            caption: true,
            mediaUrls: true,
            likeCount: true,
            commentCount: true,
            createdAt: true,
          },
        },
        pets: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
          select: {
            id: true,
            name: true,
            species: true,
            breed: true,
            gender: true,
            avatarUrl: true,
            bio: true,
            isMissing: true,
            highlightPostIds: true,
          },
        },
      },
    }),
  async posts(id: string, query: ProfilePageInput) {
    const where = { authorId: id, isStory: false };
    const [items, total] = await Promise.all([
      db.post.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          originalPostId: true,
          originalPost: { select: { id: true, caption: true, mediaUrls: true, author: { select: safeUser } } },
          caption: true,
          mediaUrls: true,
          likeCount: true,
          commentCount: true,
          createdAt: true,
        },
      }),
      db.post.count({ where }),
    ]);
    return { items, total };
  },
  async pets(id: string, query: ProfilePageInput) {
    const where = { ownerId: id };
    const [items, total] = await Promise.all([
      db.pet.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          name: true,
          species: true,
          breed: true,
          gender: true,
          avatarUrl: true,
          bio: true,
          isMissing: true,
          highlightPostIds: true,
        },
      }),
      db.pet.count({ where }),
    ]);
    return { items, total };
  },
  updateProfile: (id: string, data: ProfileInput) =>
    db.user.update({
      where: { id },
      data: {
        fullName: data.fullName,
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
      },
      select: safeUser,
    }),
  updateLocation: (id: string, data: LocationInput) => db.user.update({ where: { id }, data }),
  updateFcm: (id: string, fcmToken: string) =>
    db.user.update({ where: { id }, data: { fcmToken } }),
  notificationRecipients: (authorId: string) =>
    db.user.findMany({
      where: {
        id: { not: authorId },
        fcmToken: { not: null },
        latitude: { not: null },
        longitude: { not: null },
      },
      select: { fcmToken: true, latitude: true, longitude: true },
    }),
};
