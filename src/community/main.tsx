import { historyRows } from "./api";
import { MOVE_TO, reachable, samePage } from "../site/move/config";
import { publicUrl } from "../publicUrl";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { initialSiteLocale, siteLanguages } from "../i18n/registry";
import { bindSiteLocale, uiText } from "../i18n/messages";
import { useIndex } from "./Catalog";
import { Browse, Detail, Icon } from "./Pages";
import { c } from "./labels";
import "./theme.css";

const locale = initialSiteLocale();
bindSiteLocale(() => locale);
document.documentElement.lang = locale.replace("_", "-");
document.title = c("brand");
const system = matchMedia("(prefers-color-scheme: dark)");
function theme() {
  let mode;
  try {
    mode = JSON.parse(localStorage.getItem("btb.editorTheme") || "{}").theme;
  } catch {}
  document.documentElement.dataset.theme =
    mode === "light" || mode === "dark" ? mode : system.matches ? "dark" : "light";
}
theme();
system.addEventListener("change", theme);
window.addEventListener("storage", theme);
const viewKey = "btb.community.view";
function route() {
  const page = location.hash.slice(2);
  let works = false;
  try {
    works = localStorage.getItem(viewKey) === "works";
  } catch {}
  if (page === "works" || page === "templates") {
    works = page === "works";
    try {
      localStorage.setItem(viewKey, page);
    } catch {}
  }
  const view = works ? "works" : "templates";
  if (!location.hash) history.replaceState(null, "", "#/" + view);
  return { view, id: page.match(/^item\/([\w-]+)$/)?.[1] };
}
function App() {
  const [{ view, id }, setRoute] = useState(route),
    [open, show] = useState(false);
  const { items, indicator } = useIndex();
  useEffect(() => {
    function change() {
      setRoute(route());
      show(false);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const item = items?.find((row) => row.id === id);
  const back = "#/" + (item ? (item.type === "work" ? "works" : "templates") : view);
  return (
    <div className="community-site">
      <header>
        <div className="wrap top">
          <a href={back} className="brand">
            <img src={publicUrl("favicon.svg")} width="22" height="22" alt="" />
            {c("brand")}
          </a>
          <nav data-open={open} onClick={() => show(false)}>
            <a href={back}>{c("explore")}</a>
            <a href="../?community=submit">{c("post")}</a>
            <a href="../?community=history">{c("mine")}</a>
            <a className="btn" href="../">
              {c("editor")}
              <Icon name="external" />
            </a>
          </nav>
          <label className="language">
            <Icon name="globe" />
            <span>{siteLanguages.find((l) => l.id === locale)?.label}</span>
            <select
              aria-label={uiText("ui.language")}
              value={locale}
              onChange={(e) => {
                localStorage.setItem("tzgq.siteLocale", e.target.value);
                location.reload();
              }}
            >
              {siteLanguages.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="menu"
            aria-expanded={open}
            aria-label={uiText("ui.menu")}
            onClick={() => show(!open)}
          >
            <Icon name="menu" />
          </button>
        </div>
      </header>
      <main className="wrap">
        {!items ? (
          indicator
        ) : id ? (
          item ? (
            <Detail key={id} item={item} back={back} />
          ) : (
            <p>
              {c("empty")} <a href={back}>{uiText("ui.back")}</a>
            </p>
          )
        ) : (
          <Browse key={view} items={items} templates={view === "templates"} locale={locale} />
        )}
      </main>
      <footer>
        <div className="wrap">
          <span>{c("notice")}</span>
          <a href="../?community=submit">{c("submit")}</a>
        </div>
      </footer>
    </div>
  );
}
const render = () => createRoot(document.getElementById("root")!).render(<App />);
// The old address keeps the page for people whose submissions are listed in this browser.
if (MOVE_TO && !historyRows().length)
  void reachable(MOVE_TO).then((ok) => (ok ? location.replace(samePage(MOVE_TO)) : render()));
else render();
