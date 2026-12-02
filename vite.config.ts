import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

/** Production builds omit public/assets unless COPY_PUBLIC_ASSETS=1. */
function excludePublicAssets(): Plugin {
  const keep = process.env.COPY_PUBLIC_ASSETS === "1";
  return {
    name: "exclude-public-assets",
    apply: "build",
    closeBundle() {
      if (keep) return;
      const from = path.resolve("public/assets");
      const dest = path.resolve("dist/assets");
      if (!fs.existsSync(from) || !fs.existsSync(dest)) return;
      for (const name of fs.readdirSync(from)) {
        fs.rmSync(path.join(dest, name), { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), excludePublicAssets()],
});
