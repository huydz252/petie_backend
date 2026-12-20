import { postRepository } from "../repositories/post.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { HttpError } from "../shared/http-error.js";
import type {
  CommentsPageInput,
  FeedInput,
  PostInput,
  PostUpdate,
} from "../schemas/post.schema.js";
import type { z } from "zod";
import type { commentSchema } from "../schemas/post.schema.js";
type CommentInput = z.infer<typeof commentSchema>;
export const postService = {
  savedIds: (userId: string) => postRepository.savedIds(userId),
  save: (postId: string, userId: string) => postRepository.save(postId, userId),
  unsave: (postId: string, userId: string) => postRepository.unsave(postId, userId),
  async feed(userId: string, q: FeedInput) {
    const { posts, total } = await postRepository.feed(userId, q);
    return {
      items: posts.map(({ likes, ...post }) => ({
        ...post,
        liked: likes.length > 0,
        comments: [...post.comments]
          .reverse()
          .map(({ likes: commentLikes, _count, ...comment }) => ({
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
    const existing = await postRepository.owned(postId, userId);
    if (!existing) throw new HttpError(404, "Không tìm thấy bài viết của bạn");
    const caption = data.caption === undefined ? existing.caption : data.caption;
    const mediaUrls = data.mediaUrls === undefined ? existing.mediaUrls : data.mediaUrls;
    if (!caption?.trim() && mediaUrls.length === 0)
      throw new HttpError(400, "Bài viết cần nội dung hoặc ảnh");
    if (data.petIds) for (const id of new Set(data.petIds)) await requireOwnedPet(id, userId);
    return postRepository.update(postId, data);
  },
  async remove(postId: string, userId: string) {
    if (!(await postRepository.owned(postId, userId)))
      throw new HttpError(404, "Không tìm thấy bài viết của bạn");
    await postRepository.remove(postId);
  },
  toggleLike: postRepository.toggleLike,
  async comment(postId: string, userId: string, input: CommentInput) {
    const comment = await postRepository.comment(postId, userId, input);
    return { ...comment, likedByMe: false, likeCount: 0 };
  },
  deleteComment(postId: string, commentId: string, userId: string) {
    return postRepository.deleteComment(postId, commentId, userId);
  },
  async editComment(postId: string, commentId: string, userId: string, content: string) {
    const { likes, _count, ...comment } = await postRepository.editComment(
      postId,
      commentId,
      userId,
      content,
    );
    return { ...comment, likedByMe: likes.length > 0, likeCount: _count.likes };
  },
  async comments(postId: string, userId: string, page: CommentsPageInput) {
    const result = await postRepository.comments(postId, userId, page);
    return {
      items: result.items.map(({ likes, _count, ...comment }) => ({
        ...comment,
        likedByMe: likes.length > 0,
        likeCount: _count.likes,
      })),
      nextCursor: result.nextCursor,
    };
  },
  toggleCommentLike(postId: string, commentId: string, userId: string) {
    return postRepository.toggleCommentLike(postId, commentId, userId);
  },
};
