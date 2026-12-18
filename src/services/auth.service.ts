import bcrypt from "bcryptjs";
import { userRepository } from "../repositories/user.repository.js";
import { HttpError } from "../shared/http-error.js";
import type { RegisterInput, LoginInput } from "../schemas/auth.schema.js";
import type { TokenService } from "./token.service.js";
export function createAuthService(tokens: TokenService) {
  return {
    async register(input: RegisterInput) {
      const user = await userRepository.create(
        input.email.toLowerCase(),
        await bcrypt.hash(input.password, 12),
        input.fullName,
      );
      return { user, ...tokens.issue(user.id) };
    },
    async login(input: LoginInput) {
      const user = await userRepository.byEmail(input.email.toLowerCase());
      if (!user || !(await bcrypt.compare(input.password, user.passwordHash)))
        throw new HttpError(401, "Email hoặc mật khẩu không đúng");
      return {
        user: { id: user.id, fullName: user.fullName, avatarUrl: user.avatarUrl },
        ...tokens.issue(user.id),
      };
    },
    async refresh(token: string) {
      const id = tokens.verifyRefresh(token);
      if (!(await userRepository.byId(id))) throw new HttpError(401, "Token không hợp lệ");
      return tokens.issue(id);
    },
  };
}
