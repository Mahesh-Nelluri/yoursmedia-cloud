import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiTarget = process.env.VITE_API_PROXY || "http://127.0.0.1:5000";
const previewPort = Number(process.env.PORT) || 3001;
// Extra hostnames for the dev/preview server behind a proxy (comma separated, opt-in per process).
// Example: ALLOWED_HOSTS=my-preview.example.com npm run dev
const extraHosts = (process.env.ALLOWED_HOSTS || process.env.PREVIEW_HOSTS || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: previewPort,
    ...(extraHosts.length ? { allowedHosts: extraHosts } : {}),
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: previewPort,
    ...(extraHosts.length ? { allowedHosts: extraHosts } : {}),
  },
});
