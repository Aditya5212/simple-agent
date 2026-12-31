import { ImageResponse } from "next/og";

export const alt = "Simple Agent — Answers grounded in your own documents.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          backgroundColor: "#eae7e1",
          color: "#292826",
          border: "12px solid #292826",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "54px",
                height: "54px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#292826",
                color: "#f3f1ec",
                fontSize: "20px",
                fontWeight: 700,
                letterSpacing: "-0.04em",
              }}
            >
              SA
            </div>
            <div
              style={{
                fontSize: "18px",
                fontWeight: 600,
                letterSpacing: "0.28em",
                textTransform: "uppercase",
              }}
            >
              Simple Agent
            </div>
          </div>
          <div
            style={{
              padding: "8px 16px",
              border: "1px solid #b8b3a8",
              fontSize: "14px",
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#5f5c56",
            }}
          >
            GPT-6 Luna · RAG
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div
            style={{
              fontSize: "74px",
              fontWeight: 700,
              lineHeight: 1.04,
              letterSpacing: "-0.04em",
              maxWidth: "900px",
            }}
          >
            Answers grounded in your own documents.
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#5f5c56",
              maxWidth: "780px",
            }}
          >
            Monochrome AI chat workspace with session-scoped pgvector retrieval,
            persistent memory, and atomic rate limits.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #c9c4ba",
            paddingTop: "24px",
            fontSize: "15px",
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color: "#6b6861",
          }}
        >
          <span>Next.js 16 · Mastra · Prisma 7</span>
          <span>Open-Source Template</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
