import "dotenv/config";
import { prisma } from "../src/lib/prisma";

async function main() {
  const userId = process.argv[2];
  if (!userId) {
    console.error("Usage: tsx scripts/inspect-conversations.ts <userId>");
    process.exit(1);
  }

  console.info("Fetching recent conversations for:", userId);

  const convos = await prisma.aIAgentConversation.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  for (const c of convos) {
    console.log("---");
    console.log("id:", c.id);
    console.log("createdAt:", c.createdAt.toISOString());
    console.log("status:", c.status);
    console.log("userMessage:", c.userMessage);
    console.log("aiResponse:", c.aiResponse?.slice(0, 200));
    console.log("metadata:", JSON.stringify(c.metadata ?? null, null, 2));
  }

  if (convos.length === 0) console.log("No conversations found for this user.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
