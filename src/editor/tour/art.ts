import { installTourImages, publicUrl } from "../../publicUrl";
import { installFullTourIndex, installTourIndex, type ArtSource } from "../releaseArt";

type Row = {
  images: Record<string, string>;
  aliases?: Record<string, string>;
  pages?: string[];
  page?: string;
  sources?: Record<string, ArtSource>;
};

const pending = new Map<string, Promise<void>>();
export function pageArt(key: string) {
  return Promise.resolve(pending.get(key)).then(publish);
}

let publish: () => void = () => {};
export function streamTourArt(signal: AbortSignal, path: string) {
  const ready = new Map<string, () => void>();
  const sources: Record<string, ArtSource> = {};
  let aliases: Row["aliases"];
  let header!: () => void;
  const started = new Promise<void>((resolve) => {
    header = resolve;
  });
  let published = -1;
  publish = () => {
    const count = Object.keys(sources).length;
    if (count === published || signal.aborted) return;
    published = count;
    installTourIndex(sources, aliases);
  };
  function accept(row: Row) {
    installTourImages(row.images);
    Object.assign(sources, row.sources);
    if (row.pages) {
      aliases = row.aliases;
      for (const key of row.pages) {
        pending.set(key, new Promise((resolve) => ready.set(key, resolve)));
      }
      header();
    }
    if (row.page) {
      pending.delete(row.page);
      ready.get(row.page)?.();
    }
  }
  async function read() {
    if (import.meta.env.DEV) return;
    const response = await fetch(publicUrl(path), { signal });
    if (!response.ok || !response.body) return;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let fragments: string[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const pieces = value.split("\n");
      for (let i = 0; i < pieces.length - 1; i++) {
        fragments.push(pieces[i]);
        accept(JSON.parse(fragments.join("")));
        fragments = [];
      }
      fragments.push(pieces.at(-1)!);
    }
  }
  // Missing bundle (e.g. an offline preview) still has the editor's built-in fallback art.
  void read()
    .catch(() => undefined)
    .finally(() => {
      if (!signal.aborted) {
        pending.clear();
      }
      ready.forEach((resolve) => resolve());
      header();
    })
    .then(async () => {
      publish();
      await installFullTourIndex(signal);
      publish = () => {};
    })
    // Without the full list the pickers show letters for the other items.
    .catch(() => undefined);
  return started;
}
