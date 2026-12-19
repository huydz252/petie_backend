import { searchRepository } from "../repositories/search.repository.js";
import type { SearchInput } from "../schemas/search.schema.js";

export const searchService = {
  async search(userId: string, input: SearchInput) {
    const [users, posts] = await Promise.all([
      searchRepository.users(input),
      searchRepository.posts(userId, input),
    ]);
    return {
      users,
      posts: posts.map(({ likes, ...post }) => ({ ...post, liked: likes.length > 0 })),
    };
  },
};
