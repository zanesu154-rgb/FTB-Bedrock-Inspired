import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { publicUrl } from "../publicUrl";
import { rarityInk } from "../schema/bounty";
import type { Bounty } from "../schema/quest";
import { rewardArt } from "../export/detailUi";
import { vanillaTextureUrl } from "../skin/itemArt";
import { uiText } from "../ui/siteLanguage";
import type { DataField } from "./bountyFields";
import { Popover } from "./DetailEditor";
import { useCarouselIcon } from "./entityArtMotion";

/** Settings on the journal's right page, written as "name …… value". A row opens its field in a small popover. */
export function JournalDataRows({ fields, icon, phone }: {
  fields: DataField[]; icon: (id: string) => string | null | undefined; phone: boolean;
}) {
  const [open, setOpen] = useState<{ id: string; anchor: DOMRect }>();
  const [picking, setPicking] = useState<string>();
  const popover = useRef<HTMLDivElement>(null);
  const current = open && fields.find(field => field.id === open.id);
  const picker = picking && fields.find(field => field.id === picking)?.pick?.(() => setPicking(undefined));
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(undefined);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog.modal-root[open]")) return;
      event.preventDefault();
      // The bounty behind this popover also closes on Escape, from another listener on the window.
      event.stopImmediatePropagation();
      close();
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target && !popover.current?.contains(target) && !target.closest("dialog.modal-root, [data-journal-data]")) close();
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  return <>
    {fields.map(field => <div key={field.id} className="journal-data" data-journal-data={field.id}>
      <span>{field.short}</span><i />
      {field.value && <b>{field.value}</b>}
      {field.flag && <img alt="" src={publicUrl(`template/Quests_RP/textures/tzgq/journal/journal_state_${field.flag.on ? "complete" : "active"}.png`)} />}
      {field.icon && <DataIcon field={field} icon={icon} />}
      <button type="button" aria-label={field.short + (field.value ? " " + field.value : "")} aria-pressed={field.flag?.on}
        aria-expanded={field.flag ? undefined : open?.id === field.id}
        onClick={event => {
          if (field.flag) { setOpen(undefined); field.flag.toggle(); return; }
          const anchor = event.currentTarget.getBoundingClientRect();
          setOpen(open?.id === field.id ? undefined : { id: field.id, anchor });
        }} />
      {field.pick && <button type="button" className="journal-data-pick" aria-label={field.short + " " + uiText("ui.choose")}
        onClick={() => { setOpen(undefined); setPicking(field.id); }} />}
    </div>)}
    {open && current && createPortal(<div data-field-popover="">
      <Popover phone={phone} close={() => setOpen(undefined)} anchor={open.anchor} refObject={popover} label={current.short}>
        <div className="bounty-popover">{current.editor}</div>
      </Popover>
    </div>, document.body)}
    {picker}
  </>;
}

function DataIcon({ field, icon }: { field: DataField; icon: (id: string) => string | null | undefined }) {
  const item = field.icon && "item" in field.icon ? field.icon.item : undefined;
  const src = useCarouselIcon(item ? icon(item) : vanillaTextureUrl(rewardArt({ id: "xp", type: "xp", amount: 1, unit: "points" })), item);
  return src ? <img alt="" src={src} /> : null;
}

export const JournalDivider = ({ children }: { children: ReactNode }) => <div className="journal-count journal-divider"><i />{children}<i /></div>;

/** A bounty listed on its pool's page, drawn like a condition: name above, rarity below. */
export function JournalPoolBounty({ offer, name, rarity, art, open }: {
  offer: Bounty; name: string; rarity: string; art: (id: string) => string | null | undefined; open: () => void;
}) {
  const src = useCarouselIcon(art(offer.icon), offer.icon);
  return <div className="journal-condition">
    <div className="journal-slot">{src && <img alt="" src={src} />}</div>
    <div className="journal-condition-name">{name}</div>
    <div className="journal-progress" style={{ color: rarityInk[offer.rarity ?? "common"] }}>{rarity}</div>
    <button type="button" className="journal-row-button" data-journal-pool-bounty={offer.id} aria-label={name + " " + rarity} onClick={open} />
  </div>;
}

/**
 * A page of the bounty editor that is not a bounty: the board or a pool.
 * It lists settings; a player's reputation and totals belong to the player view.
 */
export function JournalBoardPage({ kind, title, subtitle, icon, art, children }: {
  kind: "board" | "pool"; title: string; subtitle: string; icon: string; art: (id: string) => string | null | undefined; children: ReactNode;
}) {
  const src = useCarouselIcon(art(icon), icon);
  return <div className="journal-detail" data-journal-board={kind}>
    <div className="journal-heading">
      <div className="journal-icon">{src && <img alt="" src={src} />}</div>
      <div className="journal-heading-title"><span>{title}</span></div>
      <span className="journal-subtitle">{subtitle}</span>
    </div>
    <div className="journal-scroll">{children}</div>
  </div>;
}
