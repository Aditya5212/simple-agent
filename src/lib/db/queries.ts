import "server-only";

import { prisma } from "@/lib/prisma";
import { ChatbotError } from "../errors";
import { generateDummyPassword, generateHashedPassword } from "./utils";

export async function getUser(email: string) {
  try {
    return await prisma.user.findMany({ where: { email } });
  } catch (error) {
    console.error("[db] getUser failed", error);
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
    console.error("[db] createUser failed", error);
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
    console.error("[db] createGuestUser failed", error);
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
    console.error("[db] getOrCreateDevUser failed", error);
    throw new ChatbotError(
      "bad_request:database",
      "Failed to get or create dev user"
    );
  }
}
