import { searchRepository } from "../repositories/search.repository.js";
import type { SearchInput } from "../schemas/search.schema.js";

export const searchService = {
  async search(userId: string, input: SearchInput) {
    const [users, posts] = await Promise.all([
      searchRepository.users(input),
      searchRepository.posts(userId, input),
    ]);
    return {
      users: users.slice(0, input.limit),
      posts: posts.slice(0, input.limit).map(({ likes, ...post }) => ({
        ...post,
        liked: likes.length > 0,
      })),
      page: input.page,
      hasMoreUsers: users.length > input.limit,
      hasMorePosts: posts.length > input.limit,
    };
  },
};
