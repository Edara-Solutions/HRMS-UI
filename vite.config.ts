import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const platformNoIndex = (enabled: boolean): Plugin => ({
  name: "platform-noindex",
  transformIndexHtml: () =>
    enabled
      ? [{ tag: "meta", attrs: { name: "robots", content: "noindex, nofollow" }, injectTo: "head" }]
      : [],
});

export default defineConfig(({ mode }) => ({
  envPrefix: ["VITE_", "ALLOW_"],
  plugins: [
    platformNoIndex(loadEnv(mode, process.cwd(), "VITE_").VITE_ENABLE_PLATFORM_PORTAL === "true"),
    tanstackRouter({
      target: "react",
      routesDirectory: "src/app/routes",
      generatedRouteTree: "src/routeTree.gen.ts",
      quoteStyle: "double",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@/app": fileURLToPath(new URL("./src/app", import.meta.url)),
      "@/generated": fileURLToPath(new URL("./contracts/generated", import.meta.url)),
      "@/features": fileURLToPath(new URL("./src/features", import.meta.url)),
      "@/pages": fileURLToPath(new URL("./src/pages", import.meta.url)),
      "@/routeTree.gen": fileURLToPath(new URL("./src/routeTree.gen.ts", import.meta.url)),
      "@/shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
      "@/widgets": fileURLToPath(new URL("./src/widgets", import.meta.url)),
    },
  },
  build: {
    // Budget the shared vendor chunk separately from route-specific contracts.
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const path = id.replaceAll("\\", "/");
          if (path.includes("/node_modules/")) return "vendor";
          if (
            path.includes("/src/shared/public-api/") ||
            /\/src\/shared\/api\/transport\/(public-api|config)\.ts$/.test(path)
          )
            return "public-transport";
          if (/\/src\/shared\/(ui|lib|config|i18n)\//.test(path)) return "presentation";
          if (
            path.endsWith("/src/shared/api/contracts/contract-runtime.ts") ||
            path.endsWith("/contracts/generated/metadata.ts")
          )
            return "contract-runtime";
        },
      },
    },
  },
  server: {
    port: 3000,
    strictPort: false,
  },
}));
