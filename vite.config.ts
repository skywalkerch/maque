import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import packageJson from "./package.json" with { type: "json" };
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import fs from "node:fs";
// @ts-expect-error type error without @types/node package
import path from "node:path";
const host = process.env.TAURI_DEV_HOST;

function collectFiles(root: string, current = root): string[] {
  if (!fs.existsSync(current)) return [];
  const result: string[] = [];
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const fullPath = path.join(current, entry.name);
    if (entry.isDirectory()) result.push(...collectFiles(root, fullPath));
    else result.push(fullPath);
  }
  return result;
}

function excalidrawFontsPlugin(): Plugin {
  let fontsDir = "";
  const resolveFontsDir = () => {
    if (!fontsDir) {
      fontsDir = path.resolve(
        process.cwd(),
        "node_modules/@excalidraw/excalidraw/dist/prod/fonts",
      );
    }
    return fontsDir;
  };
  return {
    name: "maque-excalidraw-fonts",
    configureServer(server) {
      server.middlewares.use("/excalidraw/fonts", (req, res, next) => {
        const root = resolveFontsDir();
        let relative = decodeURIComponent((req.url ?? "").split("?")[0]);
        relative = relative.replace(/^\/+/, "");
        if (!relative) return next();
        const target = path.resolve(root, relative);
        if (
          target !== root &&
          !target.startsWith(`${root}${path.sep}`)
        ) {
          return next();
        }
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
          return next();
        }
        const ext = path.extname(target).toLowerCase();
        res.setHeader(
          "Content-Type",
          ext === ".woff2"
            ? "font/woff2"
            : ext === ".woff"
              ? "font/woff"
              : ext === ".ttf"
                ? "font/ttf"
                : "application/octet-stream",
        );
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        fs.createReadStream(target).pipe(res);
      });
    },
    generateBundle() {
      const root = resolveFontsDir();
      for (const file of collectFiles(root)) {
        const relative = path.relative(root, file).split(path.sep).join("/");
        this.emitFile({
          type: "asset",
          fileName: `excalidraw/fonts/${relative}`,
          source: fs.readFileSync(file),
        });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), excalidrawFontsPlugin()],
  define: {
    __MAQUE_VERSION__: JSON.stringify(packageJson.version),
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
