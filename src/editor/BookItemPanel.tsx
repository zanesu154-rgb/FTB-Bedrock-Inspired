import { transfer } from "../whatsNew/transfers";
import { MiddleSelect } from "../ui/MiddleSelect";
import { useEffect, useState } from "react";
import { validateBookPng } from "../export/bookArt";
import { message, uiText as t } from "../i18n/messages";
import { catalogLocale, siteLanguages, type SiteLocale } from "../i18n/registry";
import type { BookIngredient, BookItem } from "../schema/bookItem";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { useTransientError } from "../ui/useSiteNotice";
import { IconGrid } from "./forms/Appearance";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { describeResource } from "./resourceCatalog";
import { ResourceArt, ResourcePicker } from "./ResourcePicker";
import { useResourceNames } from "./useResourceNames";
import "./bookItem.css";

const defaultIcon = "minecraft:written_book";
const defaults: BookIngredient[] = [{ itemId: "minecraft:book" }, { itemId: "minecraft:compass" }];
type Slot = BookIngredient | null;
type Upload = { logicalId: string; blob: File; url: string };
type Picker = { id: string; choose: (id: string) => void; clear?: () => void };

export function BookItemPanel() {
  const projectId = useEditor(s => s.projectId);
  const [open, setOpen] = useState<string>();
  return <>
    <button type="button" className="book-item-open" data-book-item-open aria-haspopup="dialog" onClick={event => {
      event.currentTarget.closest("details")?.removeAttribute("open");
      if (projectId) setOpen(projectId);
    }}>{t("ui.bookItem.title")}</button>
    {open && open === projectId && <BookDialog close={() => setOpen(undefined)} />}
  </>;
}

function IngredientSlots({ slots, change, pick, unlock = false }: {
  slots: Slot[]; change: (next: Slot[]) => void; pick: (picker: Picker) => void; unlock?: boolean;
}) {
  const { locale, lang, itemNames, iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const lookup = useResourceNames(locale);
  const [selected, select] = useState(0);
  const update = (index: number, value: Slot) => {
    const next = slots.slice();
    next[index] = value;
    change(next);
  };
  const entries = slots.map(slot => {
    if (!slot) return null;
    const entry = describeResource("item", slot.itemId, { locale, lang, itemNames }, iconUrls, release, uploadedIconIds);
    return { ...entry, label: lookup("item", slot.itemId, entry[catalogLocale(locale)]) };
  });
  const current = slots[selected];
  return <div className="book-ingredients">
    <div className={unlock ? "book-unlock-list" : "book-grid"}>
      {entries.map((entry, i) => {
        const label = t("ui.bookItem.slot", { n: i + 1 });
        return <button key={i} type="button" data-book-slot={unlock ? undefined : i}
          data-unlock-slot={unlock ? i : undefined} aria-pressed={!!entry && selected === i}
          aria-label={entry ? label + " · " + entry.label : label} title={entry?.id || label}
          onClick={() => {
            select(i);
            pick({ id: entry?.id ?? "", choose: id => {
              if (id !== entry?.id) update(i, { itemId: id });
            }, clear: entry ? () => update(i, null) : undefined });
          }}>
          {entry ? <ResourceArt icon={entry.icon} label={entry.label} /> : "+"}
        </button>;
      })}
    </div>
    {current && <div className="book-slot-options">
      <span>{entries[selected]?.label}<small>{current.itemId}</small></span>
      <label className="field">{t("ui.bookItem.data")}
        <input data-book-data={!unlock || undefined} type="number" min={0} max={32767} step={1}
          value={current.data ?? ""} placeholder="—" onChange={event => update(selected, {
            itemId: current.itemId, data: event.target.value === "" ? undefined : Math.max(0, Math.min(32767, Math.trunc(Number(event.target.value)))),
          })} />
      </label>
      <button type="button" className="ghost" data-book-clear={!unlock || undefined}
        onClick={() => update(selected, null)}>{t("ui.clear")}</button>
    </div>}
  </div>;
}

function useUpload() {
  const [upload, setUpload] = useState<Upload>();
  useEffect(() => () => { if (upload) URL.revokeObjectURL(upload.url); }, [upload]);
  return [upload, setUpload] as const;
}

function BookDialog({ close }: { close: () => void }) {
  const state = useEditor();
  const initial = state.config.bookItem;
  const release = useReleaseArt();
  const [names, setNames] = useState(initial?.name ?? {});
  const [previewLocale, preview] = useState(state.locale);
  const [glint, setGlint] = useState(initial?.glint ?? false);
  const [starter, setStarter] = useState(state.grantStarterBook);
  const [icon, setIcon] = useState(initial?.icon);
  const [bookFile, setBookFile] = useUpload();
  const [packFile, setPackFile] = useUpload();
  const [pack, setPack] = useState(initial?.packIcon?.kind ?? "default");
  const asset = packFile?.logicalId ?? (initial?.packIcon?.kind === "upload" ? initial.packIcon.asset : undefined);
  const artwork = bookFile?.url ?? editorArtwork(icon ?? defaultIcon, state.iconUrls, release, state.uploadedIconIds);
  const [recipe, setRecipe] = useState(initial?.recipe?.kind ?? "shapeless");
  const [slots, setSlots] = useState<Slot[]>(() => {
    const value = initial?.recipe;
    if (value?.kind === "shaped") return value.pattern;
    const items = value?.kind === "shapeless" ? value.ingredients : defaults;
    return Array.from({ length: 9 }, (_, i) => items[i] ?? null);
  });
  const [unlock, setUnlock] = useState(initial?.unlock?.kind ?? "items");
  const [items, setItems] = useState(initial?.unlock?.kind === "items" ? initial.unlock.items : [defaults[1]]);
  const [picker, pick] = useState<Picker>();
  const [icons, showIcons] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useTransientError();
  const ingredients = slots.filter((slot): slot is BookIngredient => !!slot);
  const name = Object.fromEntries(Object.entries(names).filter(([, value]) => value?.trim()));
  const invalidName = Object.values(name).some(value => [...value].length > 48 || /[\x00-\x1f\x7f]/.test(value));
  const warning = invalidName ? "invalidName" : recipe !== "none" && !ingredients.length ? "empty" :
    recipe !== "none" && unlock === "items" && !items.length ? "emptyUnlock" : pack === "upload" && !asset ? "packRequired" : undefined;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function upload(kind: "book" | "pack") {
    return <>
      <label className="ghost book-upload">{t("ui.uploadPNG")}
        <input data-book-upload={kind} type="file" accept="image/png" disabled={busy} onChange={event => {
          const blob = event.target.files?.[0];
          event.target.value = "";
          if (!blob) return;
          void run(async () => {
            if (blob.size > (kind === "book" ? 64 : 256) * 1024)
              throw Error(t(kind === "book" ? "ui.bookItem.invalidBookPng" : "ui.bookItem.invalidPackPng"));
            validateBookPng(new Uint8Array(await blob.arrayBuffer()), kind);
            const logicalId = kind + "_" + crypto.randomUUID().replaceAll("-", "").slice(0, 24);
            const file = { logicalId, blob, url: URL.createObjectURL(blob) };
            if (kind === "book") { setBookFile(file); setIcon(logicalId); }
            else setPackFile(file);
          });
        }} />
      </label>
      <small>{t(kind === "book" ? "ui.bookItem.invalidBookPng" : "ui.bookItem.invalidPackPng")}</small>
    </>;
  }

  function save() {
    if (warning) return;
    const value: BookItem = {};
    if (Object.keys(name).length) value.name = name;
    if (glint) value.glint = true;
    if (icon && icon !== defaultIcon) value.icon = icon;
    if (recipe === "none") value.recipe = { kind: "none" };
    else {
      if (recipe === "shaped") value.recipe = { kind: "shaped", pattern: slots };
      else if (ingredients.length !== 2 || ingredients.some((item, i) => item.itemId !== defaults[i].itemId || item.data !== undefined))
        value.recipe = { kind: "shapeless", ingredients };
      if (unlock === "always") value.unlock = { kind: "always" };
      else if (items.length !== 1 || items[0].itemId !== defaults[1].itemId || items[0].data !== undefined)
        value.unlock = { kind: "items", items };
    }
    if (pack === "book") value.packIcon = { kind: "book" };
    if (pack === "upload" && asset) value.packIcon = { kind: "upload", asset };
    void run(async () => {
      // Keep uploads in the draft until confirmation, so Cancel leaves no project assets behind.
      const files = [bookFile, pack === "upload" ? packFile : undefined].filter((file): file is Upload => !!file);
      if (files.length) await transfer(state.importBlobs(files.map(({ logicalId, blob }) => ({ logicalId, blob }))));
      if (useEditor.getState().projectId !== state.projectId) return;
      state.setBookItem(Object.keys(value).length ? value : undefined);
      if (starter !== state.grantStarterBook) state.setGrantStarterBook(starter);
      close();
    });
  }

  function nameField(id: SiteLocale) {
    return <label className="field" key={id}>{t("ui.name")} · {siteLanguages.find(row => row.id === id)?.label}
      <input data-book-name={id} value={names[id] ?? ""} placeholder={message(id, "tzgq.ui.book")}
        onFocus={() => preview(id)} onChange={e => setNames({ ...names, [id]: e.target.value })} />
    </label>;
  }
  const packSource = pack === "book" ? artwork : packFile?.url ?? (asset && state.iconUrls[asset]);
  return <>
    <Modal title={t("ui.bookItem.title")} busy={busy} onClose={close} onSubmit={save}
      footer={<>
        {(error || warning) && <small className="book-error" role="alert">{error || t("ui.bookItem." + warning)}</small>}
        <button type="submit" className="modal-action" disabled={busy || !!warning}>{t("ui.confirm")}</button>
      </>}>
      <div className="book-item-panel">
        <section className="book-item-preview">
          <div className="book-sample">
            <div className="book-item-cover" data-glint={glint} style={{ "--book-mask": `url("${artwork}")` } as React.CSSProperties}>
              {artwork && <img className="editor-icon" src={artwork} alt="" />}
            </div>
            <strong>{names[previewLocale]?.trim() || message(previewLocale, "tzgq.ui.book")}</strong>
          </div>
          {recipe !== "none" ? <IngredientSlots slots={slots} change={setSlots} pick={pick} /> :
            <span>{t("ui.bookItem.none")}</span>}
        </section>
        <label className="field">{t("ui.bookItem.recipe")}
          <MiddleSelect data-book-recipe value={recipe} onChange={e => setRecipe(e.target.value as typeof recipe)}>
            {(["none", "shapeless", "shaped"] as const).map(id => <option value={id} key={id}>{t("ui.bookItem." + id)}</option>)}
          </MiddleSelect>
        </label>
        <section>
          {nameField(state.locale)}
          <details><summary>{t("ui.bookItem.names")}</summary>
            {siteLanguages.filter(row => row.id !== state.locale).map(row => nameField(row.id))}
          </details>
          <small>{t("ui.bookItem.nameHint")}</small>
        </section>
        <section>
          <h3>{t("ui.bookItem.texture")}</h3>
          <div className="book-actions">
            <button type="button" className="ghost" data-book-icon onClick={() => showIcons(true)}>{t("ui.chooseIcon")}</button>
            <button type="button" className="ghost" onClick={() => { setBookFile(undefined); setIcon(undefined); setError(null); }}>{t("ui.reset")}</button>
            {upload("book")}
          </div>
          <label className="modal-check"><input data-book-glint type="checkbox" checked={glint}
            onChange={e => setGlint(e.target.checked)} />{t("ui.bookItem.glint")}</label>
        </section>
        <section>
          {recipe !== "none" && <>
            <label className="field">{t("ui.bookItem.unlock")}
              <MiddleSelect data-book-unlock value={unlock} onChange={event => setUnlock(event.target.value as typeof unlock)}>
                <option value="always">{t("ui.bookItem.always")}</option>
                <option value="items">{t("ui.bookItem.items")}</option>
              </MiddleSelect>
            </label>
            {unlock === "items" && <IngredientSlots unlock slots={items.length === 8 ? items : [...items, null]}
              change={next => setItems(next.filter((slot): slot is BookIngredient => !!slot))} pick={pick} />}
          </>}
          <label className="modal-check"><input data-book-starter type="checkbox" checked={starter}
            onChange={e => setStarter(e.target.checked)} />{t("ui.giveAQuestBookOnFirstJoin")}</label>
          {recipe === "none" && !starter && <p role="status">{t("ui.bookItem.unobtainable")}</p>}
        </section>
        <section>
          <label className="field">{t("ui.bookItem.packIcon")}
            <MiddleSelect data-book-pack value={pack} onChange={event => { setPack(event.target.value as typeof pack); setError(null); }}>
              <option value="default">{t("ui.default")}</option>
              <option value="book">{t("ui.bookItem.fromBook")}</option>
              <option value="upload">{t("ui.uploadPNG")}</option>
            </MiddleSelect>
          </label>
          <div className="book-actions">
            {pack !== "default" && packSource && <img className="book-pack-icon" data-kind={pack} src={packSource} alt={t("ui.bookItem.packIcon")} />}
            {pack === "upload" && upload("pack")}
          </div>
        </section>
      </div>
    </Modal>
    {picker && <ResourcePicker target={{ kind: "item", id: picker.id }} onCommit={picker.choose}
      onClose={() => pick(undefined)} onClear={picker.clear} />}
    {icons && <IconGrid value={icon ?? defaultIcon} itemOnly close={() => showIcons(false)} choose={id => {
      showIcons(false);
      void run(async () => {
        if (state.uploadedIconIds.has(id)) {
          const bytes = (await state.readUploads()).get(id);
          if (!bytes) throw Error(t("ui.bookItem.missingTexture", { id }));
          validateBookPng(bytes, "book");
        }
        setBookFile(undefined);
        setIcon(id);
      });
    }} />}
  </>;
}
