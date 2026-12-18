import { useEffect, useState } from "react";

import { uiText as t } from "../i18n/messages";
import { readIndex, reusable, type Item } from "./api";
import { c, languageName, licenseName } from "./labels";

export function useIndex() {
  const [items, setItems] = useState<Item[]>(),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    readIndex().then(
      (rows) => {
        if (active) setItems(rows);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  const indicator = failed ? (
    <p role="alert">
      {c("failed")}{" "}
      <button
        type="button"
        onClick={() => {
          setFailed(false);
          retry(attempt + 1);
        }}
      >
        {t("ui.retry")}
      </button>
    </p>
  ) : !items ? (
    <progress />
  ) : null;
  return { items, indicator };
}
export function matches(i: Item, q: string) {
  return [i.title, i.author, ...i.requiredAddons.map((a) => a.name)].some((v) =>
    v.toLowerCase().includes(q.toLowerCase().trim()),
  );
}
export function Catalog({ choose }: { choose: (item: Item) => void }) {
  const { items, indicator } = useIndex();
  const [query, search] = useState(""),
    [language, setLanguage] = useState(""),
    [addon, setAddon] = useState("");
  if (!items) return indicator;
  const rows = items.filter(reusable);
  const filtered = rows.filter(
    (i) =>
      matches(i, query) &&
      (!language || i.language === language) &&
      (!addon || i.requiredAddons.some((a) => a.name === addon)),
  );
  return (
    <section className="community">
      <div className="co-bar">
        <label>
          {c("search")}
          <input type="search" value={query} onChange={(e) => search(e.target.value)} />
        </label>
        <label>
          {t("ui.language")}
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">{t("ui.all")}</option>
            {[...new Set(rows.map((i) => i.language))].map((l) => (
              <option key={l} value={l}>
                {languageName(l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {c("addons")}
          <select value={addon} onChange={(e) => setAddon(e.target.value)}>
            <option value="">{t("ui.all")}</option>
            {[...new Set(rows.flatMap((i) => i.requiredAddons.map((a) => a.name)))].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      {!filtered.length && <p>{c("empty")}</p>}
      <div className="co-grid">
        {filtered.map((i) => (
          <article key={i.id}>
            <button type="button" onClick={() => choose(i)}>
              {i.screenshots[0] && <img alt="" loading="lazy" src={i.screenshots[0]} />}
              {i.title}
            </button>
            <p>
              {i.author} · {languageName(i.language)} · {licenseName(i.license)}
            </p>
            <p>{i.requiredAddons.map((a) => a.name).join(", ")}</p>
            {i.hasScripts && <strong>{c("scripts")}</strong>}
          </article>
        ))}
      </div>
    </section>
  );
}
