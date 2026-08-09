import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const uswdsRoot = path.resolve(rootDir, "node_modules/@uswds/uswds");
const uswdsDist = path.join(uswdsRoot, "dist");
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://localhost:8000";

function copyUswdsAssets(outDir: string) {
  const destRoot = path.resolve(rootDir, outDir, "uswds");
  for (const folder of ["fonts", "img"] as const) {
    fs.cpSync(path.join(uswdsDist, folder), path.join(destRoot, folder), {
      recursive: true,
    });
  }
}

function uswdsAssetsPlugin(): Plugin {
  return {
    name: "copy-uswds-assets",
    buildStart() {
      // Vite serves public/ in both dev and build (copied into dist).
      copyUswdsAssets("public");
    },
  };
}

export default defineConfig({
  plugins: [react(), uswdsAssetsPlugin()],
  css: {
    preprocessorOptions: {
      scss: {
        loadPaths: [path.join(uswdsRoot, "packages")],
        quietDeps: true,
        silenceDeprecations: ["import", "global-builtin", "color-functions"],
      },
    },
  },
  build: {
    outDir: "dist",
  },
  server: {
    proxy: {
      "/api": apiProxyTarget,
    },
  },
});
