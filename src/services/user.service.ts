import { userRepository } from "../repositories/user.repository.js";
import { HttpError } from "../shared/http-error.js";
import type { ProfilePageInput } from "../schemas/user.schema.js";
export const userService = {
  async me(id: string) {
    const user = await userRepository.me(id);
    if (!user) throw new HttpError(404, "Không tìm thấy hồ sơ");
    const { _count, ...profile } = user;
    return { ...profile, postCount: _count.posts, petCount: _count.pets };
  },
  suggested: (viewerId: string) => userRepository.suggested(viewerId),
  async profile(id: string) {
    const user = await userRepository.profile(id);
    if (!user) throw new HttpError(404, "Không tìm thấy hồ sơ");
    const { _count, ...profile } = user;
    return { ...profile, postCount: _count.posts, petCount: _count.pets };
  },
  async posts(id: string, query: ProfilePageInput) {
    if (!(await userRepository.exists(id))) throw new HttpError(404, "Không tìm thấy hồ sơ");
    const { items, total } = await userRepository.posts(id, query);
    return { items, page: query.page, total };
  },
  async pets(id: string, query: ProfilePageInput) {
    if (!(await userRepository.exists(id))) throw new HttpError(404, "Không tìm thấy hồ sơ");
    const { items, total } = await userRepository.pets(id, query);
    return { items, page: query.page, total };
  },
  updateProfile: userRepository.updateProfile,
  updateLocation: userRepository.updateLocation,
  updateFcm: userRepository.updateFcm,
};
