import type { User as PrismaUser } from "@prisma/client";

export type User = PrismaUser;
export type Visibility = "public" | "private";

export type ChatSummary = {
  id: string;
  createdAt: Date | string;
  title: string;
  userId: string;
  visibility: Visibility;
};
