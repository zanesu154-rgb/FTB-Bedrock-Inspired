import { useEffect, useMemo, useRef, useState } from "react";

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

/** Collapse repeated requests for the same export options into one build after the delay. */
export function createExportPreviewQueue(build: (key: string) => void, delay = 300) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = "";
  let built = "";
  return {
    request(key: string) {
      if (key === built || key === pending) return;
      pending = key;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        pending = "";
        built = key;
        build(key);
      }, delay);
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      pending = "";
    },
  };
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

/** Schedule one preview build, 300ms after the dialog opens or the export options change. */
export function useDebouncedPreview(key: string, ready: boolean, build: () => void | Promise<void>) {
  const [calculating, setCalculating] = useState(false);
  const buildRef = useRef(build);
  const ticket = useRef(0);
  buildRef.current = build;
  const queue = useMemo(() => createExportPreviewQueue(() => {
    const current = ++ticket.current;
    setCalculating(true);
    const finish = () => { if (current === ticket.current) setCalculating(false); };
    try {
      const result = buildRef.current();
      if (result && typeof (result as Promise<void>).then === "function") {
        void (result as Promise<void>).then(finish, finish);
      } else finish();
    } catch {
      finish();
    }
  }), []);
  useEffect(() => () => queue.cancel(), [queue]);
  useEffect(() => {
    if (!ready || !key) return;
    queue.request(key);
  }, [ready, key, queue]);
  return calculating;
}
