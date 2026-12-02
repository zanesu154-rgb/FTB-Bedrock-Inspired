/** Prefix a public file with Vite's base, so GitHub Pages project sites resolve it. */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const relative = path.replace(/^\/+/, "");
  return `${base.endsWith("/") ? base : `${base}/`}${relative}`;
}
