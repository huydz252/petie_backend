import { userRepository } from "../repositories/user.repository.js";
export const userService = {
  me: userRepository.me,
  updateProfile: userRepository.updateProfile,
  updateLocation: userRepository.updateLocation,
  updateFcm: userRepository.updateFcm,
};
