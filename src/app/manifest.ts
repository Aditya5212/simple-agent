import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Simple Agent",
    short_name: "Simple Agent",
    description:
      "A lean, monochrome AI chat and document-RAG workspace powered by GPT-6 Luna, Mastra, and pgvector.",
    start_url: "/",
    display: "standalone",
    background_color: "#eae7e1",
    theme_color: "#292826",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
