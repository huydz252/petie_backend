import { PrismaClient } from "@prisma/client";
export const db = new PrismaClient();
export const safeUser = { id: true, fullName: true, avatarUrl: true } as const;
