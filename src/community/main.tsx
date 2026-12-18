import { createRoot } from "react-dom/client";
import { initialSiteLocale, siteLanguages } from "../i18n/registry";
import { bindSiteLocale, uiText } from "../i18n/messages";
import { ThemeSettings } from "../ui/ThemeSettings";
import "../index.css";
import { Catalog, c } from "./Catalog";

const locale = initialSiteLocale();
bindSiteLocale(() => locale);
document.documentElement.lang = locale.replace("_", "-");
document.title = "BTB · " + c("browse");
createRoot(document.getElementById("root")!).render(
  <main className="community-site">
    <header className="co-bar">
      <a href="../">BTB</a>
      <h1>{c("browse")}</h1>
      <select
        aria-label={uiText("ui.language")}
        value={locale}
        onChange={(e) => {
          localStorage.setItem("tzgq.siteLocale", e.target.value);
          location.reload();
        }}
      >
        {siteLanguages.map((row) => (
          <option key={row.id} value={row.id}>
            {row.label}
          </option>
        ))}
      </select>
      <details>
        <summary>{uiText("ui.editorTheme")}</summary>
        <ThemeSettings />
      </details>
    </header>
    <Catalog />
  </main>,
);
