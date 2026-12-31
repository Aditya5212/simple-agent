import "server-only";

import { createLogger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { ChatbotError } from "../errors";
import { generateDummyPassword, generateHashedPassword } from "./utils";

const log = createLogger({ component: "db-queries" });

export async function getUser(email: string) {
  try {
    return await prisma.user.findMany({ where: { email } });
  } catch (error) {
    log.error("get_user_failed", { error });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get user by email"
    );
  }
}

export async function createUser(email: string, password: string) {
  const hashedPassword = generateHashedPassword(password);

  try {
    return await prisma.user.create({
      data: { email, password: hashedPassword },
    });
  } catch (error) {
    log.error("create_user_failed", { error });
    throw new ChatbotError("bad_request:database", "Failed to create user");
  }
}

export async function createGuestUser() {
  const email = `guest-${Date.now()}`;
  const password = generateDummyPassword();

  try {
    const guestUser = await prisma.user.create({
      data: {
        email,
        password,
        isAnonymous: true,
      },
      select: { id: true, email: true },
    });
    return [guestUser];
  } catch (error) {
    log.error("create_guest_user_failed", { error });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to create guest user"
    );
  }
}

export async function getOrCreateDevUser() {
  const email = process.env.DEV_USER_EMAIL?.trim() || "dev@local.dev";
  const name = process.env.DEV_USER_NAME?.trim() || "Dev User";

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, image: true },
    });

    if (existing) {
      return existing;
    }

    return await prisma.user.create({
      data: {
        email,
        name,
        password: generateDummyPassword(),
        emailVerified: true,
        isAnonymous: false,
      },
      select: { id: true, email: true, name: true, image: true },
    });
  } catch (error) {
    log.error("get_or_create_dev_user_failed", { error });
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get or create dev user"
    );
  }
}
