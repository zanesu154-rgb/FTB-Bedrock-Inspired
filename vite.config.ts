import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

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
    // Project site: https://zanesu154-rgb.github.io/FTB-Bedrock-Inspired/
    base: command === "build" ? "/FTB-Bedrock-Inspired/" : "/",
    define: {
      __BTB_BUILD__: JSON.stringify(buildId),
    },
    plugins: [react(), tailwindcss(), templateBuildInfo(buildId), excludePublicAssets()],
  };
});
