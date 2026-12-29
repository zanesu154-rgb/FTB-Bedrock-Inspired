// The entries a player has read, in pieces that fit a dynamic property.
import { bookId } from "./generated/window.js";

const PIECE = 8000;
const name = piece => `tzgq:g:${bookId}${piece ? ":" + piece : ""}`;

export function loadRead(player) {
  let text = "";
  for (let piece = 0; ; piece++) {
    const value = player.getDynamicProperty(name(piece));
    if (typeof value !== "string") break;
    text += value;
  }
  if (!text) return new Set();
  try {
    const { v, read } = JSON.parse(text);
    if (v === 1 && Array.isArray(read)) return new Set(read.filter(id => typeof id === "string"));
  } catch { /* Starting again is better than not opening the book. */ }
  return new Set();
}

export function saveRead(player, read) {
  const text = JSON.stringify({ v: 1, read: [...read] });
  let piece = 0;
  for (; piece * PIECE < text.length; piece++) player.setDynamicProperty(name(piece), text.slice(piece * PIECE, (piece + 1) * PIECE));
  // A shorter list must not be followed by the rest of a longer one.
  while (player.getDynamicProperty(name(piece)) !== undefined) player.setDynamicProperty(name(piece++), undefined);
}
