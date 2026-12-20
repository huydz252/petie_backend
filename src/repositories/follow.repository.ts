import { db } from "./database.js";

export const followRepository = {
  async state(viewerId: string, targetId: string) {
    const [followerCount, followingCount, follow] = await Promise.all([
      db.follow.count({ where: { followingId: targetId } }),
      db.follow.count({ where: { followerId: targetId } }),
      db.follow.findUnique({
        where: { followerId_followingId: { followerId: viewerId, followingId: targetId } },
        select: { followerId: true },
      }),
    ]);
    return { followerCount, followingCount, isFollowing: follow !== null };
  },
  follow: (viewerId: string, targetId: string) =>
    db.follow.upsert({
      where: { followerId_followingId: { followerId: viewerId, followingId: targetId } },
      update: {},
      create: { followerId: viewerId, followingId: targetId },
    }),
  unfollow: (viewerId: string, targetId: string) =>
    db.follow.deleteMany({ where: { followerId: viewerId, followingId: targetId } }),
};
