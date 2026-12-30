import { isDevLoginEnabled, signIn } from "@/app/(auth)/auth";

export async function GET(request: Request) {
  if (!isDevLoginEnabled) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const rawRedirect = searchParams.get("redirectUrl") || "/chat/new";
  const redirectUrl =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
      ? rawRedirect
      : "/chat/new";

  return signIn("dev", { redirect: true, redirectTo: redirectUrl });
}
