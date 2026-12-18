import { useEffect, useState } from "react";
import { API } from "./config";
import { Modal } from "../ui/Modal";
import { uiText as t } from "../i18n/messages";
import { useEditor } from "../store/editorStore";
import { decodeBackup } from "../store/backup";
import { readIndex, reusable, MiB, type Item } from "./api";
import { c, licenseName } from "./labels";

export async function fetchTemplate(source: Item | string, signal: AbortSignal) {
  const item = typeof source === "string" ? (await readIndex()).find((row) => row.id === source) : source;
  if (!item || !reusable(item)) throw Error();
  const response = await fetch(item.downloads.backup!, { signal, credentials: "omit" });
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
          void fetch(API + "/api/items/" + encodeURIComponent(ready.item.id) + "/use", {
            method: "POST",
            keepalive: true,
          }).catch(() => {});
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
