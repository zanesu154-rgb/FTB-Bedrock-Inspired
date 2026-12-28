import { contrastRatio } from "../ui/contrast";
import { MIN_TEXT_CONTRAST, bytesOf } from "./colors";

/** The completion toast of BTB (docs/spec/toast-editing.md). */
export const TOAST_COLORS = ["heading", "name", "border", "background"] as const;
export type ToastColor = typeof TOAST_COLORS[number];
export type ToastStyle = "auto" | "btb" | "wupo" | "ba";
/** What the whole book shares. Only changed values are stored. */
export type BookToast = { style?: Exclude<ToastStyle, "auto">; maxVisible?: number; colors?: Partial<Record<ToastColor, string>> };
/** What one quest says instead of "Quest Complete" and its title. */
export type QuestToast = { headingKey?: string; nameKey?: string };

/** The border and the background are those of the game's own textures/ui/greyBorder. */
export const TOAST_DEFAULTS: Record<ToastColor, string> = { heading: "#FFE64D", name: "#FFFFFF", border: "#555555", background: "#212121" };
export const TOAST_FRAME = "textures/tzgq/toast_frame";
export const TOAST_FRAME_METADATA = { base_size: [16, 16] as [number, number], nineslice_size: 4 };

export const toastColor = (toast: BookToast | undefined, name: ToastColor) => toast?.colors?.[name] ?? TOAST_DEFAULTS[name];
export const ownToastFrame = (toast: BookToast | undefined) => !!(toast?.colors?.border || toast?.colors?.background);
export const hardToReadToast = (color: string, background: string) => contrastRatio(color, background) < MIN_TEXT_CONTRAST;

/** Leaves out everything that equals the default. */
export function tidyToast({ style, maxVisible, colors }: { style?: ToastStyle; maxVisible?: number; colors?: BookToast["colors"] }, defaultVisible: number): BookToast | undefined {
  const own = Object.fromEntries(TOAST_COLORS.flatMap(name => colors?.[name] && colors[name] !== TOAST_DEFAULTS[name] ? [[name, colors[name]]] : []));
  const next: BookToast = {
    ...(style && style !== "auto" ? { style } : {}),
    ...(maxVisible !== undefined && maxVisible !== defaultVisible ? { maxVisible } : {}),
    ...(Object.keys(own).length ? { colors: own } : {}),
  };
  return Object.keys(next).length ? next : undefined;
}

/**
 * A black line, two units of border and the background: 16 × 16, stretched from four units in. Two corners are cut
 * one unit deeper than the others, as in the game's own frame.
 */
export function toastFrame(border: string, background: string): Uint8Array {
  const size = 16, rgba = new Uint8Array(size * size * 4);
  const edge = bytesOf(border), fill = bytesOf(background);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = Math.min(x, size - 1 - x), b = Math.min(y, size - 1 - y), near = Math.min(a, b);
    const cut = x < size / 2 === y < size / 2 ? 2 : 3;
    if (a + b < cut) continue;
    const color = near === 0 || a + b === cut ? [0, 0, 0] : near < 3 || a + b < 7 ? edge : fill;
    rgba.set([...color, 255], (y * size + x) * 4);
  }
  return rgba;
}
