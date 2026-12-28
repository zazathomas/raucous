import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "icons/favicon.svg",
        "icons/apple-touch-icon.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/icon-maskable-512.png",
      ],
      manifest: {
        name: "Raucous — Play Loud",
        short_name: "Raucous",
        description:
          "Play loud together — mobile-first party games for friends and social clubs. Join instantly via QR code and play Trivia, Charades, and more.",
        theme_color: "#F6F1E3",
        background_color: "#F6F1E3",
        display: "standalone",
        start_url: "/",
        scope: "/",
        categories: ["games", "entertainment", "social"],
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,mp3}"],
        navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/sounds/],
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;

          const normalized = id.replace(/\\/g, "/");

          if (
            normalized.includes("/react/") ||
            normalized.includes("/react-dom/") ||
            normalized.includes("/scheduler/") ||
            normalized.includes("/react-router") ||
            normalized.includes("/react-router-dom/")
          ) {
            return "vendor-react";
          }

          if (
            normalized.includes("/lucide-react/") ||
            normalized.includes("/qrcode/")
          ) {
            return "vendor-ui";
          }

          if (normalized.includes("/zod/")) {
            return "vendor-zod";
          }

          return "vendor";
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://127.0.0.1:3001",
        ws: true,
      },
    },
  },
});
