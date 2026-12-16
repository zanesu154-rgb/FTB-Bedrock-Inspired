import runtime from "./optionalAddons.js?raw";

// Keep the pre-feature source verbatim, including whitespace, for required and
// unrelated books. Only marked lines in the shipped Bedrock scripts are optional.
export function addonScript(source: string, enabled: boolean) {
  if (!source.includes("// @addons")) return source;
  let inBlock = false;
  const output: string[] = [];
  for (const line of source.split("\n")) {
    const marker = line.trim();
    if (marker === "// @addons-begin" || marker === "// @addons-end") {
      if (inBlock === (marker === "// @addons-begin")) throw Error("Unbalanced @addons marker");
      inBlock = !inBlock;
    } else if (marker.endsWith(" // @addons")) {
      if (enabled) output.push(line.replace(/ \/\/ @addons(?=\s*$)/, ""));
    } else if (enabled || !inBlock) output.push(line);
  }
  if (inBlock) throw Error("Unclosed @addons marker");
  return output.join("\n");
}

export function installAddonRuntime(files: Map<string, Uint8Array>) {
  const root = "Quests_BP/scripts/";
  const path = root + "config/index.js";
  const source = new TextDecoder().decode(files.get(path));
  const encoder = new TextEncoder();
  files.set(root + "generated/optionalAddons.js", encoder.encode(runtime));
  files.set(path, encoder.encode(`import { installAddonChecks } from "../generated/optionalAddons.js";\n${source}\ninstallAddonChecks(campaigns, config);\n`));
}
