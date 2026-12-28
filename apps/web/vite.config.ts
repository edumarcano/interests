import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const workerTarget = process.env.WORKER_URL || "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        target: workerTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
