import { useEffect, useState } from "react";
import { Modal } from "../ui/Modal";
import { uiText as t } from "../i18n/messages";
import { useEditor } from "../store/editorStore";
import { decodeBackup } from "../store/backup";
import { readIndex, reusable, MiB, type Item } from "./api";
import { c, licenseName } from "./Catalog";

// GitHub's browser_download_url may redirect without a CORS header.
// The public Releases API also serves the same asset as octet-stream.
export async function downloadBackup(url: string, signal: AbortSignal) {
  try {
    const direct = await fetch(url, { signal, credentials: "omit" });
    if (direct.ok) return direct;
  } catch (error) {
    if (signal.aborted) throw error;
  }
  const match =
    /^https:\/\/github\.com\/zanesu154-rgb\/BTB-Community\/releases\/download\/(sub-[\w-]+)\/backup\.json$/i.exec(
      url,
    );
  if (!match) throw Error();
  const releases = "https://api.github.com/repos/zanesu154-rgb/BTB-Community/releases/";
  const info = await fetch(releases + "tags/" + match[1], { signal, credentials: "omit" });
  if (!info.ok) throw Error();
  const asset = (await info.json()).assets.find((a: { name: string }) => a.name === "backup.json");
  if (!Number.isSafeInteger(asset?.id) || asset.size > 10 * MiB) throw Error();
  return fetch(releases + "assets/" + asset.id, {
    signal,
    credentials: "omit",
    headers: { Accept: "application/octet-stream" },
  });
}

export async function fetchTemplate(source: Item | string, signal: AbortSignal) {
  const item = typeof source === "string" ? (await readIndex()).find((row) => row.id === source) : source;
  if (!item || !reusable(item)) throw Error();
  const response = await downloadBackup(item.downloads.backup!, signal);
  if (!response.ok || Number(response.headers.get("content-length")) > 10 * MiB) throw Error();
  const blob = await response.blob();
  if (blob.size > 10 * MiB) throw Error();
  const raw = await blob.text();
  const { siteLocale, locale } = useEditor.getState();
  await decodeBackup(raw, siteLocale, locale);
  const text = JSON.stringify({
    ...JSON.parse(raw),
    exportIdentity: null,
    lockedModes: {},
    progressModeLocked: false,
    name: item.title,
  });
  return { item, text };
}
export function Template({ source, close }: { source: Item | string; close: () => void }) {
  const [ready, setReady] = useState<Awaited<ReturnType<typeof fetchTemplate>>>(),
    [error, fail] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetchTemplate(source, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setReady(data);
      },
      () => {
        if (!controller.signal.aborted) fail(true);
      },
    );
    return () => controller.abort();
  }, [source]);
  return (
    <Modal
      title={t("ui.newProject")}
      onClose={close}
      busy={busy}
      onSubmit={async () => {
        if (!ready || error) return;
        setBusy(true);
        try {
          await useEditor.getState().restoreProject(ready.text);
          close();
        } catch {
          fail(true);
          setBusy(false);
        }
      }}
      footer={
        <button className="modal-action" disabled={!ready || busy || error}>
          {c("use")}
        </button>
      }
    >
      {error ? (
        <p role="alert">{c("failed")}</p>
      ) : ready ? (
        <p>
          {ready.item.title} · {ready.item.author} · {licenseName(ready.item.license)}
        </p>
      ) : (
        <progress />
      )}
    </Modal>
  );
}
