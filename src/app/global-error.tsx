"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", error.digest ?? error.message);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#eae7e1",
          color: "#292826",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        <main
          style={{
            width: "100%",
            maxWidth: "420px",
            border: "1px solid #d1cdc4",
            backgroundColor: "#f3f1ec",
            padding: "32px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              marginBottom: "24px",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "32px",
                height: "32px",
                backgroundColor: "#292826",
                color: "#f3f1ec",
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              SA
            </span>
            <span
              style={{
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: "10px",
                letterSpacing: "0.24em",
                textTransform: "uppercase",
                color: "#6b6861",
              }}
            >
              Fatal Error
            </span>
          </div>

          <h1
            style={{
              margin: 0,
              fontSize: "24px",
              fontWeight: 600,
              letterSpacing: "-0.03em",
            }}
          >
            Unable to load Simple Agent.
          </h1>
          <p
            style={{
              marginTop: "10px",
              fontSize: "14px",
              lineHeight: 1.6,
              color: "#5f5c56",
            }}
          >
            A critical application error occurred. Please try reloading.
          </p>

          {error.digest && (
            <p
              style={{
                marginTop: "16px",
                fontFamily: "ui-monospace, SFMono-Regular, monospace",
                fontSize: "11px",
                color: "#6b6861",
              }}
            >
              Ref: {error.digest}
            </p>
          )}

          <button
            onClick={() => reset()}
            style={{
              marginTop: "24px",
              height: "40px",
              padding: "0 20px",
              border: "1px solid #292826",
              backgroundColor: "#292826",
              color: "#f3f1ec",
              fontSize: "14px",
              fontWeight: 500,
              cursor: "pointer",
            }}
            type="button"
          >
            Reload app
          </button>
        </main>
      </body>
    </html>
  );
}
