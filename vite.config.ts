import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const keepOpfsProxyExternal = (): Plugin => ({
  name: "keep-sqlite-opfs-proxy-external",
  enforce: "post",
  config(config) {
    config.build ??= {};
    config.build.assetsInlineLimit = (filePath: string) =>
      filePath.endsWith("sqlite3-opfs-async-proxy.js") ? false : true;
  },
});

// https://vite.dev/config/
export default defineConfig({
  server: {
    allowedHosts: [".e2b.app"],
    headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" },
  },
  preview: { headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  plugins: [react(), tailwindcss(), viteSingleFile(), keepOpfsProxyExternal()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
