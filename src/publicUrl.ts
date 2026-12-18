const tourImages = new Map<string, string>();
export function installTourImages(images: Record<string, string>) {
  for (const [path, url] of Object.entries(images)) tourImages.set(path, url);
}

/** Prefix a public file with Vite's base, so GitHub Pages project sites resolve it. */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const relative = path.replace(/^\/+/, "");
  if (tourImages.has(relative)) return tourImages.get(relative)!;
  return `${base.endsWith("/") ? base : `${base}/`}${relative}`;
}
