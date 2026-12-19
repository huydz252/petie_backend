import { postRepository } from "../repositories/post.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import type { FeedInput, PostInput, PostUpdate } from "../schemas/post.schema.js";
export const postService = {
  async feed(userId: string, q: FeedInput) {
    const { posts, total } = await postRepository.feed(userId, q);
    return {
      items: posts.map(({ likes, ...post }) => ({
        ...post,
        liked: likes.length > 0,
        comments: post.comments.map(({ likes: commentLikes, _count, ...comment }) => ({
          ...comment,
          likedByMe: commentLikes.length > 0,
          likeCount: _count.likes,
        })),
      })),
      page: q.page,
      total,
    };
  },
  async create(userId: string, data: PostInput) {
    for (const id of data.petIds) await requireOwnedPet(id, userId);
    return postRepository.create(userId, data);
  },
  async update(postId: string, userId: string, data: PostUpdate) {
    if (!(await postRepository.owned(postId, userId)))
      throw new HttpError(404, "Không tìm thấy bài viết của bạn");
    return postRepository.update(postId, data);
  },
  async remove(postId: string, userId: string) {
    if (!(await postRepository.owned(postId, userId)))
      throw new HttpError(404, "Không tìm thấy bài viết của bạn");
    await postRepository.remove(postId);
  },
  toggleLike: postRepository.toggleLike,
  comment: postRepository.comment,
  toggleCommentLike(postId: string, commentId: string, userId: string) {
    return postRepository.toggleCommentLike(postId, commentId, userId);
  },
};
