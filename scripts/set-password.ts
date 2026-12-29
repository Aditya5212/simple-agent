import "dotenv/config";
import { genSaltSync, hashSync } from "bcrypt-ts";
import { prisma } from "../src/lib/prisma";

async function main() {
  const userId = process.argv[2];
  const newPassword = process.argv[3];

  if (!userId || !newPassword) {
    console.error("Usage: tsx scripts/set-password.ts <userId> <newPassword>");
    process.exit(1);
  }

  console.info("Looking up user:", userId);
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user) {
    console.error("User not found");
    process.exit(2);
  }

  const salt = genSaltSync(10);
  const hashed = hashSync(newPassword, salt);

  await prisma.user.update({
    where: { id: userId },
    data: { password: hashed },
  });

  console.info("Password updated successfully for user:", userId);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
