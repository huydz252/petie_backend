import { followRepository } from "../repositories/follow.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { HttpError } from "../shared/http-error.js";

async function requireTarget(targetId: string) {
  if (!(await userRepository.exists(targetId)))
    throw new HttpError(404, "Không tìm thấy người dùng");
}

function rejectSelf(viewerId: string, targetId: string) {
  if (viewerId === targetId) throw new HttpError(400, "Bạn không thể theo dõi chính mình");
}

export const followService = {
  async state(viewerId: string, targetId: string) {
    await requireTarget(targetId);
    return followRepository.state(viewerId, targetId);
  },
  async follow(viewerId: string, targetId: string) {
    rejectSelf(viewerId, targetId);
    await requireTarget(targetId);
    await followRepository.follow(viewerId, targetId);
    return followRepository.state(viewerId, targetId);
  },
  async unfollow(viewerId: string, targetId: string) {
    rejectSelf(viewerId, targetId);
    await requireTarget(targetId);
    await followRepository.unfollow(viewerId, targetId);
    return followRepository.state(viewerId, targetId);
  },
};
