import { redirect } from "next/navigation";
import { auth, isDevLoginEnabled } from "@/app/(auth)/auth";
import { LandingPage } from "@/components/landing/landing-page";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();

  if (session?.user?.id) {
    redirect("/chat/new");
  }

  return <LandingPage devLoginEnabled={isDevLoginEnabled} />;
}
