import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Trip & Expense Tracker",
    short_name: "TripTracker",
    description: "Offline mobile trip itinerary and expense tracking PWA.",
    start_url: "/",
    display: "standalone",
    background_color: "#090b0a",
    theme_color: "#090b0a",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
