import type { RequestHandler } from "express";
import type { AuthRequest } from "../shared/http.js";
import type { TokenService } from "../services/token.service.js";
import { HttpError } from "../shared/http-error.js";
export function authenticate(tokens: TokenService): RequestHandler {
  return (req: AuthRequest, _res, next) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer /, "");
      if (!token) throw new Error();
      req.userId = tokens.verifyAccess(token);
      next();
    } catch {
      next(new HttpError(401, "Vui lòng đăng nhập lại"));
    }
  };
}
