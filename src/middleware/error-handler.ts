import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { HttpError } from "../shared/http-error.js";
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error && typeof error === "object" && "type" in error && "status" in error) {
    if (error.type === "entity.too.large" && error.status === 413) {
      res.status(413).json({ message: "Nội dung gửi lên quá lớn" });
      return;
    }
    if (error.type === "entity.parse.failed" && error.status === 400) {
      res.status(400).json({ message: "JSON không hợp lệ" });
      return;
    }
  }
  if (error instanceof z.ZodError) {
    res
      .status(400)
      .json({ message: error.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ") });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034") {
      res.setHeader("Retry-After", "1");
      res.status(503).json({ message: "Máy chủ đang bận. Vui lòng thử lại." });
      return;
    }
    if (error.code === "P2025") {
      res.status(404).json({ message: "Không tìm thấy dữ liệu" });
      return;
    }
    res.status(error.code === "P2002" ? 409 : 400).json({
      message: error.code === "P2002" ? "Dữ liệu đã tồn tại" : "Không thể thực hiện thao tác",
    });
    return;
  }
  console.error(error);
  res.status(500).json({ message: "Lỗi máy chủ. Vui lòng thử lại." });
};
