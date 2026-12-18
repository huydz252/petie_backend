import type { Request, Response, NextFunction } from "express";
export interface AuthRequest extends Request {
  userId?: string;
}
export const userId = (req: AuthRequest) => req.userId!;
export const asyncHandler =
  (handler: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
