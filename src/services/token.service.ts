import jwt from "jsonwebtoken";
import type { AppConfig } from "../config/environment.js";
import { HttpError } from "../shared/http-error.js";
export function createTokenService(config: AppConfig) {
  return {
    issue(id: string) {
      return {
        accessToken: jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: "15m" }),
        refreshToken: jwt.sign({ sub: id, type: "refresh" }, config.refreshSecret, {
          expiresIn: "7d",
        }),
      };
    },
    verifyAccess(token: string) {
      const p = jwt.verify(token, config.jwtSecret);
      if (typeof p === "string" || !p.sub) throw new Error("Invalid access token");
      return p.sub;
    },
    verifyRefresh(token: string) {
      let p: jwt.JwtPayload;
      try {
        p = jwt.verify(token, config.refreshSecret) as jwt.JwtPayload;
      } catch {
        throw new HttpError(401, "Phiên đăng nhập hết hạn");
      }
      if (p.type !== "refresh" || !p.sub) throw new HttpError(401, "Token không hợp lệ");
      return p.sub;
    },
  };
}
export type TokenService = ReturnType<typeof createTokenService>;
