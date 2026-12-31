import { compare } from "bcrypt-ts";
import NextAuth, { type DefaultSession } from "next-auth";
import type { DefaultJWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import { DUMMY_PASSWORD } from "@/lib/constants";
import {
  createGuestUser,
  getOrCreateDevUser,
  getUser,
} from "@/lib/db/queries";
import { createLogger } from "@/lib/logger";
import { authConfig } from "./auth.config";

const log = createLogger({ component: "auth" });

export type UserType = "guest" | "regular";

export const isDevLoginEnabled =
  process.env.NODE_ENV !== "production" ||
  process.env.ALLOW_DEV_LOGIN === "true";

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
      type: UserType;
    } & DefaultSession["user"];
  }

  interface User {
    id?: string;
    email?: string | null;
    type: UserType;
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id: string;
    type: UserType;
  }
}

const providers = [
  Credentials({
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = String(credentials.email ?? "").trim();
      const password = String(credentials.password ?? "");
      if (!email || !password) {
        return null;
      }

      const users = await getUser(email);

      if (users.length === 0) {
        await compare(password, DUMMY_PASSWORD);
        return null;
      }

      const [user] = users;

      if (!user.password) {
        await compare(password, DUMMY_PASSWORD);
        return null;
      }

      const passwordsMatch = await compare(password, user.password);

      if (!passwordsMatch) {
        return null;
      }

      return { ...user, type: "regular" };
    },
  }),
  Credentials({
    id: "guest",
    credentials: {},
    async authorize() {
      const [guestUser] = await createGuestUser();
      return { ...guestUser, type: "guest" };
    },
  }),
  ...(isDevLoginEnabled
    ? [
        Credentials({
          id: "dev",
          credentials: {},
          async authorize() {
            if (!isDevLoginEnabled) {
              return null;
            }
            const devUser = await getOrCreateDevUser();
            return { ...devUser, type: "regular" };
          },
        }),
      ]
    : []),
];

export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
} = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.type = user.type;
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
        session.user.type = token.type;
      }

      return session;
    },
  },
  logger: {
    error(error: Error) {
      const errorName = error?.name ?? "";
      const errorMessage = error?.message ?? "";
      if (
        errorName === "CredentialsSignin" ||
        errorMessage.startsWith("CredentialsSignin")
      ) {
        return;
      }
      log.error("nextauth_error", { error });
    },
    warn(code) {
      log.warn("nextauth_warn", { code });
    },
    debug() {
      return;
    },
  },
});
