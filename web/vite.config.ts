import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    assetsDir: "app-assets",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        order: resolve(__dirname, "order.html"),
        admin: resolve(__dirname, "admin.html"),
      },
    },
  },
});
