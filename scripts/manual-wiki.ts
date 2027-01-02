// Writes the manual into a clone of the GitHub wiki: node --import tsx scripts/manual-wiki.ts <folder>
import fs from "node:fs";
import path from "node:path";
import { MARK, wikiFiles } from "../src/manual/wiki";

const folder = process.argv[2];
if (!folder) throw Error("Name the folder of the wiki");
const files = wikiFiles();
for (const name of fs.readdirSync(folder)) {
  const file = path.join(folder, name);
  if (name.endsWith(".md") && !files.has(name) && fs.readFileSync(file, "utf8").startsWith(MARK)) fs.unlinkSync(file);
}
for (const [name, text] of files) fs.writeFileSync(path.join(folder, name), text);
console.log(`${files.size} wiki pages`);
