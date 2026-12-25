/** Set for each deployment by the Pages workflow; tests set the window field instead. docs/spec/site-domain.md */
type Addresses = { to?: string; from?: string };
const given: Addresses | undefined = typeof window === "undefined" ? undefined : (window as { __btbMove?: Addresses }).__btbMove;
const address = (value?: string) => value ? value.replace(/\/*$/, "/") : "";

/** The new site. Only the old address has it. */
export const MOVE_TO = address(given?.to ?? import.meta.env.VITE_MOVE_TO);
/** The old site. Only the new address has it. */
export const MOVE_FROM = address(given?.from ?? import.meta.env.VITE_MOVE_FROM);

export const siteName = (url: string) => new URL(url).host;

/** The same page on the other site, with its parameters and hash. */
export function samePage(site: string, { pathname, search, hash } = window.location, base = import.meta.env.BASE_URL || "/") {
  const params = new URLSearchParams(search);
  params.delete("move");
  const query = params.toString();
  return site + (pathname.startsWith(base) ? pathname.slice(base.length) : "") + (query && "?" + query) + hash;
}

/** Some networks reach only one of the two sites. Nobody is sent to an address that does not answer. */
export async function reachable(site: string) {
  try {
    const response = await fetch(site + "version.json?t=" + Date.now(), { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch { return false; }
}
