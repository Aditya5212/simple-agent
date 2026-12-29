import { Suspense } from "react";
import { isDevLoginEnabled } from "../auth";
import { LoginContent } from "./login-content";

export const dynamic = "force-dynamic";

function LoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="animate-pulse text-muted-foreground">Loading...</div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <LoginContent devLoginEnabled={isDevLoginEnabled} />
    </Suspense>
  );
}
