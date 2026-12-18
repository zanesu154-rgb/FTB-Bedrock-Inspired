import { useEffect, useState } from "react";
import { siteLanguages } from "../i18n/registry";
import { uiText as t } from "../i18n/messages";
import { readIndex, reusable, licenses, type Item } from "./api";
import "./community.css";

export const c = (key: string) => t("community." + key);
export const languageName = (id: string) => siteLanguages.find((row) => row.id === id)?.label || id;
export const licenseName = (id: string) =>
  id === licenses[0] ? c("play") : id === licenses[1] ? c("credit") : id;
const locationId = () => location.hash.match(/^#\/item\/([\w-]+)$/)?.[1];

export function Catalog({ choose }: { choose?: (item: Item) => void }) {
  const [items, setItems] = useState<Item[]>(),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  const [id, setId] = useState(locationId);
  const [query, search] = useState(""),
    [type, setType] = useState(""),
    [language, setLanguage] = useState(""),
    [addon, setAddon] = useState("");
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
  useEffect(() => {
    function change() {
      setId(locationId());
      document.querySelector(".community-site")?.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (failed)
    return (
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
    );
  if (!items) return <progress />;
  const rows = choose ? items.filter(reusable) : items;
  const detail = !choose && id;
  const filtered = detail
    ? rows.filter((i) => i.id === id)
    : rows.filter(
        (i) =>
          (!type || i.type === type) &&
          (!language || i.language === language) &&
          (!addon || i.requiredAddons.includes(addon)) &&
          i.title.toLowerCase().includes(query.trim().toLowerCase()),
      );
  function filter(
    label: string,
    value: string,
    set: (v: string) => void,
    options: string[],
    name = (v: string) => v,
  ) {
    return (
      <label>
        {label}
        <select value={value} onChange={(e) => set(e.target.value)}>
          <option value="">{t("ui.all")}</option>
          {[...new Set(options)].map((v) => (
            <option key={v} value={v}>
              {name(v)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="community">
      {detail ? (
        <a href="#/">{t("ui.back")}</a>
      ) : (
        <div className="co-bar">
          <label>
            {t("ui.title")}
            <input type="search" value={query} onChange={(e) => search(e.target.value)} />
          </label>
          {!choose && filter(c("type"), type, setType, ["work", "template"], c)}
          {filter(
            t("ui.language"),
            language,
            setLanguage,
            rows.map((i) => i.language),
            languageName,
          )}
          {filter(
            c("addons"),
            addon,
            setAddon,
            rows.flatMap((i) => i.requiredAddons),
          )}
        </div>
      )}
      {!filtered.length && <p>{c("empty")}</p>}
      <div className={detail ? "co-detail" : "co-grid"}>
        {filtered.map((i) => {
          const cover = (
            <>
              {!detail && i.screenshots[0] && (
                <img loading="lazy" src={i.screenshots[0]} alt="" referrerPolicy="no-referrer" />
              )}
              {i.title}
            </>
          );
          return (
            <article key={i.id}>
              <h2>
                {detail ? (
                  i.title
                ) : choose ? (
                  <button type="button" onClick={() => choose(i)}>
                    {cover}
                  </button>
                ) : (
                  <a href={"#/item/" + i.id}>{cover}</a>
                )}
              </h2>
              <p>
                {c("author")} · {i.author}
              </p>
              <p>
                {c(i.type)} · {languageName(i.language)} · {licenseName(i.license)}
              </p>
              {!!i.requiredAddons.length && (
                <p>
                  {c("addons")} · {i.requiredAddons.join(", ")}
                </p>
              )}
              {i.hasScripts && <strong>{c("scripts")}</strong>}
              {detail && (
                <>
                  <p>{i.description}</p>
                  {i.hasScripts && <p>{c("scriptInfo")}</p>}
                  <div className="co-bar">
                    {(["pc", "mobile", "backup"] as const).map(
                      (k) =>
                        i.downloads[k] && (
                          <a key={k} href={i.downloads[k]} download>
                            {t("ui.download")} ·{" "}
                            {k === "backup" ? c(k) : t(k === "pc" ? "ui.desktop" : "ui.phone")}
                          </a>
                        ),
                    )}
                    {reusable(i) && (
                      <a className="primary" href={"../?template=" + i.id}>
                        {c("use")}
                      </a>
                    )}
                  </div>
                  {i.screenshots.map((src, n) => (
                    <img key={n} src={src} alt={i.title} referrerPolicy="no-referrer" />
                  ))}
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
