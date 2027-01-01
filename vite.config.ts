import { version } from "./package.json";
import { zipSync } from "fflate";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { MANUAL_INPUT, manualPages } from "./src/manual/build";

function resolveBuildId(): string {
  if (process.env.BTB_BUILD_ID) return process.env.BTB_BUILD_ID;
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return String(Date.now());
  }
}

function templateBuildInfo(buildId: string): Plugin {
  const payload = `${JSON.stringify({ build: buildId })}\n`;
  const writePublic = () => {
    const target = path.resolve("public/template/build.json");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, payload);
  };
  return {
    name: "template-build-info",
    buildStart() {
      writePublic();
    },
    configureServer() {
      writePublic();
    },
    // Serve preview inputs in one round trip. Keep the original files and
    // manifest untouched for real exports, including the build identity check.
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version }) });
      const files: Record<string, Uint8Array> = {};
      const manifest: string[] = JSON.parse(fs.readFileSync("public/template/manifest.json", "utf8"));
      for (const file of manifest) files[file] = fs.readFileSync(path.join("public/template", file));
      for (const dir of ["skin/btb", "skin/blueprint", "skin/quests"]) {
        for (const name of fs.readdirSync(path.join("public", dir))) {
          if (dir === "skin/quests" && !/^background_.*\.png$/.test(name)) continue;
          const file = dir + "/" + name;
          files[file] = fs.readFileSync(path.join("public", file));
        }
      }
      this.emitFile({ type: "asset", fileName: "template/preview.zip", source: zipSync(files) });
    },
    closeBundle() {
      const distTarget = path.resolve("dist/template/build.json");
      if (fs.existsSync(path.dirname(distTarget))) fs.writeFileSync(distTarget, payload);
    },
  };
}

/** Production builds omit public/assets unless COPY_PUBLIC_ASSETS=1. */
function excludePublicAssets(): Plugin {
  const keep = process.env.COPY_PUBLIC_ASSETS === "1";
  return {
    name: "exclude-public-assets",
    apply: "build",
    closeBundle() {
      const dist = path.resolve("dist");
      const index = path.join(dist, "index.html");
      if (fs.existsSync(index)) fs.copyFileSync(index, path.join(dist, "404.html"));
      if (keep) return;
      const from = path.resolve("public/assets");
      const dest = path.resolve("dist/assets");
      if (!fs.existsSync(from) || !fs.existsSync(dest)) return;
      for (const name of fs.readdirSync(from)) {
        if (/^index-.*\.(css|js)$/.test(name)) continue;
        fs.rmSync(path.join(dest, name), { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const buildId = mode === "test" ? "test" : resolveBuildId();
  return {
    // Project site: https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/. The new domain is built with SITE_BASE=/ (docs/spec/site-domain.md).
    base: command === "build" ? process.env.SITE_BASE || "/FTB-Bedrock-Inspired/" : "/",
    define: {
      __BTB_BUILD__: JSON.stringify(buildId),
    },
    build: { rollupOptions: { input: { index: path.resolve("index.html"), community: path.resolve("community/index.html"), privacy: path.resolve("privacy/index.html"), manual: MANUAL_INPUT } } },
    plugins: [react(), tailwindcss(), templateBuildInfo(buildId), excludePublicAssets(), manualPages()],
  };
});
