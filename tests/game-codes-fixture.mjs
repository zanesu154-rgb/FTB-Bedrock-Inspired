import { readFileSync } from "node:fs";

// The scripts of the pack that make the QR codes, for tests outside the game.
const load = async name => import("data:text/javascript;base64," + Buffer.from(readFileSync(new URL(`../public/template/Quests_BP/scripts/edit/${name}.js`, import.meta.url))).toString("base64"));
export const { deflate } = await load("deflate");
export const { digitRoom, qrCode, SIZE } = await load("qr");
