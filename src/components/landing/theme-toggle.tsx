"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

export function LandingThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      aria-label="Toggle color theme"
      className="inline-flex size-8 items-center justify-center border border-border bg-card text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
      data-testid="landing-theme-toggle"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      title="Toggle light/dark mode"
      type="button"
    >
      <SunIcon aria-hidden="true" className="hidden size-3.5 dark:block" />
      <MoonIcon aria-hidden="true" className="block size-3.5 dark:hidden" />
    </button>
  );
}
