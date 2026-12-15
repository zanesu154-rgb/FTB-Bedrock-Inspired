import { useEffect, useState, type MouseEvent } from "react";
import { Modal } from "../ui/Modal";
import { message } from "../i18n/messages";
import { uiText } from "../ui/siteLanguage";
import { publicUrl } from "../publicUrl";
import { useEditor } from "../store/editorStore";
import packageJson from "../../package.json";
import {
  DISCORD_INVITE, diagnosticLines, ensureVercount, issueLink, sponsorOrder, vercountEnabled, visitLabel,
  type SponsorId,
} from "./siteLinks";

const images: Record<SponsorId, string> = {
  wechat: publicUrl("sponsor/wechat.png"),
  alipay: publicUrl("sponsor/alipay.png"),
};

function useAvailableSponsors() {
  const [available, setAvailable] = useState<Record<SponsorId, boolean>>({ wechat: false, alipay: false });
  useEffect(() => {
    let live = true;
    for (const id of ["wechat", "alipay"] as const) {
      const img = new Image();
      img.onload = () => { if (live) setAvailable(current => ({ ...current, [id]: true })); };
      img.onerror = () => { if (live) setAvailable(current => ({ ...current, [id]: false })); };
      img.src = images[id];
    }
    return () => { live = false; };
  }, []);
  return available;
}

export function useSponsorMenu() {
  const locale = useEditor(state => state.siteLocale);
  const available = useAvailableSponsors();
  return sponsorOrder(locale, available);
}

const pixel = (rows: string[]) => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
  {rows.flatMap((row, y) => [...row].flatMap((cell, x) => cell === "#" ? [<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />] : []))}
</svg>;

export function SiteLinkButtons({ sponsor, onSponsor, onFeedback }: { sponsor: boolean; onSponsor: () => void; onFeedback: () => void }) {
  const open = (event: MouseEvent<HTMLButtonElement>, next: () => void) => {
    event.currentTarget.closest("details")?.removeAttribute("open");
    next();
  };
  return <div className="site-links">
    {sponsor && <button type="button" className="ghost tool-icon" aria-label={uiText("ui.supportTheAuthor")} title={uiText("ui.supportTheAuthor")} onClick={event => open(event, onSponsor)}>
      {pixel(["................", "......##..##....", ".....#......#...", "................", "...##########...", "...#........#.##", "...#........#..#", "...#........#.##", "...#........#...", "...##########...", "....########....", "................"])}
    </button>}
    <button type="button" className="ghost tool-icon" aria-label={uiText("ui.feedback")} title={uiText("ui.feedback")} onClick={event => open(event, onFeedback)}>
      {pixel(["................", "..############..", "..#..........#..", "..#..........#..", "..#..........#..", "..#..........#..", "..############..", ".....##.........", "......#.........", "................"])}
    </button>
  </div>;
}

export function SponsorDialog({ onClose }: { onClose: () => void }) {
  const locale = useEditor(state => state.siteLocale);
  const available = useAvailableSponsors();
  const shown = sponsorOrder(locale, available)[0];
  return <Modal title={uiText("ui.supportTheAuthor")} onClose={onClose} onSubmit={event => event.preventDefault()} footer={<button type="button" onClick={onClose}>{uiText("ui.close")}</button>}>
    {shown && <img className="sponsor-code" src={images[shown]} alt={uiText(shown === "wechat" ? "ui.wechat" : "ui.alipay")} />}
  </Modal>;
}

export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const target = state.bookTarget.kind === "custom"
    ? `${state.bookTarget.kind} ${state.bookTarget.width}×${state.bookTarget.height}`
    : state.bookTarget.kind;
  const info = {
    version: packageJson.version,
    browser: navigator.userAgent,
    language: state.siteLocale,
    target,
  };
  const bug = issueLink("bug.yml", { version: info.version, browser: info.browser, language: info.language, target: info.target });
  const lines = diagnosticLines(info);
  return <Modal title={uiText("ui.feedback")} onClose={onClose} onSubmit={event => event.preventDefault()} footer={<>
    <VisitCount />
    <button type="button" onClick={onClose}>{uiText("ui.close")}</button>
  </>}>
    <p><a href={bug} target="_blank" rel="noreferrer">{uiText("ui.reportAProblem")}</a></p>
    <p><a href={issueLink("feature.yml")} target="_blank" rel="noreferrer">{uiText("ui.suggestAChange")}</a></p>
    {DISCORD_INVITE.startsWith("https://") && <p><a href={DISCORD_INVITE} target="_blank" rel="noreferrer">{uiText("ui.joinDiscord")}</a></p>}
    <button type="button" onClick={() => void navigator.clipboard?.writeText(lines)}>{uiText("ui.copyDiagnostics")}</button>
    <pre className="diagnostics" data-diagnostics="">{lines}</pre>
    <p className="field-hint">{message(state.siteLocale, "ui.siteVersion", { version: packageJson.version })}</p>
  </Modal>;
}

/** Hidden counters the production script fills once, at startup. The feedback dialog only reads them. */
export function VercountHost() {
  useEffect(() => { ensureVercount(document); }, []);
  if (!vercountEnabled()) return null;
  return <>
    <span id="vercount_value_site_pv" hidden />
    <span id="vercount_value_site_uv" hidden />
  </>;
}

export function VisitCount() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const read = () => setLabel(visitLabel(
      document.getElementById("vercount_value_site_pv")?.textContent,
      document.getElementById("vercount_value_site_uv")?.textContent,
    ));
    read();
    const timer = window.setInterval(read, 400);
    const stop = window.setTimeout(() => window.clearInterval(timer), 8000);
    return () => { window.clearInterval(timer); window.clearTimeout(stop); };
  }, []);
  return label ? <p className="visit-count">{label}</p> : null;
}

