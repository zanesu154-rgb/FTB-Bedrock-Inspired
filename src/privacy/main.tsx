import { createRoot } from "react-dom/client";
import { initialSiteLocale, siteLanguages } from "../i18n/registry";
import { bindSiteLocale, uiText } from "../i18n/messages";
import { DISCORD_INVITE, REPOSITORY } from "../site/siteLinks";
import { publicUrl } from "../publicUrl";
// docs/spec/accounts.md §7. Change the date with the text.
import data from "./texts.json";
import "../community/theme.css";
import "./privacy.css";

const locale = initialSiteLocale();
bindSiteLocale(() => locale);
const page = data.pages[locale] ?? data.pages.en_US;
document.documentElement.lang = locale.replace("_", "-");
document.title = page.title + " · BTB";
const system = matchMedia("(prefers-color-scheme: dark)");
function theme() {
  let mode;
  try { mode = JSON.parse(localStorage.getItem("btb.editorTheme") || "{}").theme; } catch { /* Private browsing can deny access. */ }
  document.documentElement.dataset.theme = mode === "light" || mode === "dark" ? mode : system.matches ? "dark" : "light";
}
theme();
system.addEventListener("change", theme);

createRoot(document.getElementById("root")!).render(<div className="privacy">
  <header>
    <a href="../"><img src={publicUrl("favicon.svg")} width="22" height="22" alt="" /> BTB</a>
    <select aria-label={uiText("ui.language")} value={locale} onChange={event => {
      try { localStorage.setItem("tzgq.siteLocale", event.target.value); } catch { /* Private browsing can deny access. */ }
      location.reload();
    }}>{siteLanguages.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select>
  </header>
  <main>
    <h1>{page.title}</h1>
    <p className="muted">{data.updated}</p>
    <p>{page.intro}</p>
    {page.sections.map(([heading, ...lines]) => <section key={heading}>
      <h2>{heading}</h2>
      <ul>{lines.map(line => <li key={line}>{line}</li>)}</ul>
    </section>)}
    <p><a href={DISCORD_INVITE}>Discord</a> · <a href={REPOSITORY + "/issues"}>GitHub</a></p>
  </main>
</div>);
