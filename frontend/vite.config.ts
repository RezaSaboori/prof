import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  base: command === "build" ? "/static/frontend/" : "/",
  build: { manifest: true, sourcemap: true },
  server: {
    origin: "http://127.0.0.1:5183",
    port: 5183,
    strictPort: true,
    cors: { origin: /^http:\/\/(localhost|127\.0\.0\.1):\d+$/ },
  },
}));
