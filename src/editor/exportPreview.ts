import { useEffect, useRef, useState } from "react";

export type ExportPreviewOptions = {
  skin: string;
  toastStyle: string;
  toastMaxVisible: number;
  grantStarterBook: boolean;
  animateIconSequences: boolean;
  copyImportedTextures: boolean;
  addonDependencyMode: "optional" | "required";
};

export function exportPreviewKey(options: ExportPreviewOptions) {
  return JSON.stringify(options);
}

export function revokeDownloadUrls(urls: readonly string[]) {
  for (const url of urls) URL.revokeObjectURL(url);
}

export type DownloadLink = { name: string; url: string };

/** Keep fallback download URLs and revoke every one when the dialog closes. */
export function useDownloadLinks() {
  const [downloads, setDownloads] = useState<DownloadLink[]>([]);
  const downloadsRef = useRef(downloads);
  const seen = useRef(downloads);
  if (seen.current !== downloads) {
    seen.current = downloads;
    downloadsRef.current = downloads;
  }
  useEffect(() => () => revokeDownloadUrls(downloadsRef.current.map(file => file.url)), []);
  const replaceDownloads = (next: DownloadLink[]) => {
    revokeDownloadUrls(downloadsRef.current.map(file => file.url));
    downloadsRef.current = next;
    setDownloads(next);
  };
  return [downloads, replaceDownloads] as const;
}

/** A changed key is pending immediately, including during the debounce and asset loading. */
export function useDebouncedPreview<T>(key: unknown, ready: boolean, build: () => Promise<T> | T) {
  const [settled, setSettled] = useState<{ key: unknown; value?: T }>();
  const buildRef = useRef(build);
  buildRef.current = build;
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const value = await buildRef.current();
        if (active) setSettled({ key, value });
      } catch {
        // A manual download can retry a failed preview.
        if (active) setSettled({ key });
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [key, ready]);
  const calculating = !ready || settled?.key !== key;
  return { calculating, value: calculating ? undefined : settled?.value };
}
