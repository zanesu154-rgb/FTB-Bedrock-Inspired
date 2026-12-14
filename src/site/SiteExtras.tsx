import { useEffect, useState } from "react";
import { Modal } from "../ui/Modal";
import { message } from "../i18n/messages";
import { uiText } from "../ui/siteLanguage";
import { publicUrl } from "../publicUrl";
import { useEditor } from "../store/editorStore";
import packageJson from "../../package.json";
import {
  DISCORD_INVITE, diagnosticLines, issueLink, sponsorOrder, vercountEnabled, vercountScript, visitLabel,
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

export function SponsorDialog({ onClose }: { onClose: () => void }) {
  const locale = useEditor(state => state.siteLocale);
  const available = useAvailableSponsors();
  const order = sponsorOrder(locale, available);
  const [selected, setSelected] = useState<SponsorId>(locale === "zh_CN" ? "wechat" : "alipay");
  const shown = order.includes(selected) ? selected : order[0];
  return <Modal title={uiText("ui.supportTheAuthor")} onClose={onClose} onSubmit={event => event.preventDefault()} footer={<button type="button" onClick={onClose}>{uiText("ui.close")}</button>}>
    {order.length > 1 && <div className="segments" role="group" aria-label={uiText("ui.supportTheAuthor")}>
      {order.map(id => <button key={id} type="button" aria-pressed={shown === id} onClick={() => setSelected(id)}>{uiText(id === "wechat" ? "ui.wechat" : "ui.alipay")}</button>)}
    </div>}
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
  return <Modal title={uiText("ui.feedback")} onClose={onClose} onSubmit={event => event.preventDefault()} footer={<button type="button" onClick={onClose}>{uiText("ui.close")}</button>}>
    <p><a href={bug} target="_blank" rel="noreferrer">{uiText("ui.reportAProblem")}</a></p>
    <p><a href={issueLink("feature.yml")} target="_blank" rel="noreferrer">{uiText("ui.suggestAChange")}</a></p>
    {DISCORD_INVITE.startsWith("https://") && <p><a href={DISCORD_INVITE} target="_blank" rel="noreferrer">{uiText("ui.joinDiscord")}</a></p>}
    <button type="button" onClick={() => void navigator.clipboard?.writeText(lines)}>{uiText("ui.copyDiagnostics")}</button>
    <pre className="diagnostics" data-diagnostics="">{lines}</pre>
    <p className="field-hint">{message(state.siteLocale, "ui.siteVersion", { version: packageJson.version })}</p>
  </Modal>;
}

export function VisitCount() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    if (!vercountEnabled()) return;
    const script = document.createElement("script");
    script.src = vercountScript;
    script.defer = true;
    script.dataset.vercount = "1";
    document.body.append(script);
    const read = () => visitLabel(
      document.getElementById("vercount_value_site_pv")?.textContent,
      document.getElementById("vercount_value_site_uv")?.textContent,
    );
    const timer = window.setInterval(() => {
      const next = read();
      if (next) { setLabel(next); window.clearInterval(timer); }
    }, 400);
    const stop = window.setTimeout(() => window.clearInterval(timer), 8000);
    return () => { window.clearInterval(timer); window.clearTimeout(stop); script.remove(); };
  }, []);
  return <>
    <span id="vercount_value_site_pv" hidden />
    <span id="vercount_value_site_uv" hidden />
    {label && <p className="visit-count">{label}</p>}
  </>;
}

export function SiteVisits() {
  if (!vercountEnabled()) return null;
  return <div className="site-visits"><VisitCount /></div>;
}
