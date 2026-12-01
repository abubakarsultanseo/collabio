import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Collabio",
    short_name: "Collabio",
    description: "Partner outreach workspace",
    start_url: "/requests",
    scope: "/",
    display: "standalone",
    background_color: "#1f1e1c",
    theme_color: "#1f1e1c",
    icons: [
      {
        src: "/collabio-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/collabio-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
