import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 前端源码在 client/，成品直接输出到仓库根的 public/（Cloudflare Worker 的 assets 目录）。
// client/public 里放菜品照片等静态文件，构建时原样复制到 public/。
export default defineConfig({
  root: "client",
  publicDir: "public",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // 数据接口、图片、AI、许愿都转给本地 wrangler（8787），前端只做热更新
    proxy: {
      "/actions": "http://127.0.0.1:8787",
      "/api": "http://127.0.0.1:8787",
    },
  },
  build: {
    outDir: "../public",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 1600,
  },
});
