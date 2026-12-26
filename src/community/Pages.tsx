import { useMemo, useState } from "react";
import { uiText as t } from "../i18n/messages";
import { licenses, reusable, type Item } from "./api";
import { c, languageName, licenseName } from "./labels";
import { matches } from "./Catalog";
import { Markdown, summary } from "./Markdown";
import { Credit, Favorite, useCredit } from "./People";

const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  external: "M6 18 18 6M7 6h11v11",
  menu: "M4 6h16M4 12h16M4 18h16",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20Z",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
  link: "M10 14l4-4M8 10l-3 3a4 4 0 0 0 6 6l3-3M10 8l3-3a4 4 0 0 1 6 6l-3 3",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Art({ item }: { item: Item }) {
  const preview = item.shape?.preview;
  if (item.type === "work")
    return (
      <div className="cover">
        {item.screenshots[0] && (
          <img loading="lazy" alt="" src={item.screenshots[0]} referrerPolicy="no-referrer" />
        )}
      </div>
    );
  return (
    <div className="graph" aria-hidden="true">
      {preview && (
        <div>
          <svg width="100%" height="100%">
            {preview.edges.map(([a, b], i) => {
              const from = preview.nodes[a],
                to = preview.nodes[b];
              return (
                from &&
                to && (
                  <line
                    key={i}
                    x1={from.x + "%"}
                    y1={from.y + "%"}
                    x2={to.x + "%"}
                    y2={to.y + "%"}
                    stroke="var(--node-muted)"
                  />
                )
              );
            })}
          </svg>
          {preview.nodes.map(({ kind, x, y }, i) => (
            <i key={i} className={kind} style={{ left: x + "%", top: y + "%" }} />
          ))}
        </div>
      )}
    </div>
  );
}
const href = (item: Item) => "#/item/" + item.id;
const useLink = (item: Item) => "../?template=" + item.id;
const scale = (item: Item) =>
  item.shape && c("scale", { chapters: item.shape.chapters, quests: item.shape.quests });
function Meta({ item }: { item: Item }) {
  return (
    <p className="meta">
      <Credit item={item} />
      {" · " + [languageName(item.language), scale(item)].filter(Boolean).join(" · ")}
    </p>
  );
}
function Tags({ item }: { item: Item }) {
  return (
    <div className="tags">
      {item.requiredAddons.length ? (
        item.requiredAddons.map((a, i) => <span key={i}>{a.name}</span>)
      ) : (
        <span>{c("vanilla")}</span>
      )}
      <span>{licenseName(item.license)}</span>
      {item.hasScripts && <span>{c("scripts")}</span>}
    </div>
  );
}
function Counts({ item, all = false }: { item: Item; all?: boolean }) {
  const stats = item.stats;
  if (!stats) return null;
  const values = [];
  if ((all || item.type === "template") && stats.uses !== undefined)
    values.push(c("uses", { count: stats.uses }));
  if (all || item.type === "work") values.push(c("downloads", { count: stats.downloads }));
  return values.length ? <span className="counts">{values.join(" · ")}</span> : null;
}
function Downloads({ item }: { item: Item }) {
  const { pc, mobile } = item.downloads;
  return (
    <div className="links">
      {pc && (
        <a className="btn solid" href={pc}>
          <Icon name="download" />
          {c("pc")}
        </a>
      )}
      {mobile && (
        <a className={pc ? "btn" : "btn solid"} href={mobile}>
          {t("ui.phone")}
        </a>
      )}
    </div>
  );
}
export function Card({ item }: { item: Item }) {
  const template = item.type === "template";
  const excerpt = useMemo(() => summary(item.description), [item.description]);
  const download = item.downloads.pc || item.downloads.mobile;
  return (
    <article className="card">
      <a className="picture" aria-label={item.title} href={href(item)}>
        <Art item={item} />
      </a>
      <div className="card-body">
        <h2>
          <a href={href(item)}>{item.title}</a>
        </h2>
        <Meta item={item} />
        {excerpt && <p className="summary">{excerpt}</p>}
        {template && <Tags item={item} />}
        {item.type === "work" && item.hasScripts && <small>{c("scripts")}</small>}
        <Counts item={item} />
        <div className="actions">
          {!template && download && <a href={download}>{t("ui.download")}</a>}
          <a className="muted" href={href(item)}>
            {c("details")}
          </a>
          {reusable(item) && (
            <a href={useLink(item)}>
              {c("use")}
              <Icon name="arrow" />
            </a>
          )}
          <Favorite id={item.id} title={item.title} />
        </div>
      </div>
      <a className="phone-action btn" href={href(item)} aria-label={c("details")}>
        <Icon name="arrow" />
      </a>
    </article>
  );
}
const latest = (a: Item, b: Item) => (Date.parse(b.approvedAt) || 0) - (Date.parse(a.approvedAt) || 0);
export function Browse({ items, templates, locale }: { items: Item[]; templates: boolean; locale: string }) {
  const [filter, setFilter] = useState("all"),
    [query, search] = useState(""),
    [popular, sort] = useState(false);
  const rows = items.filter((i) => i.type === (templates ? "template" : "work")).sort(latest);
  const featured = !templates && rows.find((i) => i.featured);
  const weight = (i: Item) => (templates ? i.stats?.uses : i.stats?.downloads) ?? -1;
  const results = rows.filter(
    (i) =>
      matches(i, query) &&
      (filter === "all" ||
        (filter === "vanilla" && !i.requiredAddons.length) ||
        (filter === "open" && licenses.slice(2).includes(i.license)) ||
        (filter === "mobile" && i.downloads.mobile) ||
        (filter === "language" && i.language.replace("-", "_").toLowerCase() === locale.toLowerCase())),
  );
  if (popular) results.sort((a, b) => weight(b) - weight(a));
  return (
    <section className={templates ? "templates" : "works"}>
      <div className="intro">
        <div>
          <h1>
            {c(templates ? "create" : "playTitle")}
            <span>{c(templates ? "createMore" : "playMore")}</span>
          </h1>
          <p>{c(templates ? "guide" : "playGuide")}</p>
        </div>
        <div className="segments">
          {["templates", "works"].map((v, i) => (
            <a key={v} aria-current={templates === (i === 0) ? "page" : undefined} href={"#/" + v}>
              {c(i ? "works" : "find")}
            </a>
          ))}
        </div>
      </div>
      {featured && (
        <section className="feature">
          <a href={href(featured)} aria-label={featured.title}>
            <Art item={featured} />
          </a>
          <div>
            <strong>{c("featured")}</strong>
            <h2>
              <a href={href(featured)}>{featured.title}</a>
            </h2>
            <p className="summary">{summary(featured.description)}</p>
            <Meta item={featured} />
            <Tags item={featured} />
            <Downloads item={featured} />
          </div>
        </section>
      )}
      <div className="filters">
        {templates ? (
          <label>
            <Icon name="search" />
            <input
              type="search"
              placeholder={c("search")}
              aria-label={c("search")}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        ) : (
          <h2>{c("allWorks")}</h2>
        )}
        <div className="chips">
          {["all", "vanilla", templates ? "open" : "mobile", "language"].map((k) => (
            <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k === "all" ? t("ui.all") : k === "language" ? languageName(locale) : c(k)}
            </button>
          ))}
        </div>
      </div>
      <div className="sort">
        <span>
          {templates ? c("find") : c("works")} · {results.length}
        </span>
        <label>
          {c("sort")}
          <select value={popular ? "popular" : "latest"} onChange={(e) => sort(e.target.value === "popular")}>
            <option value="latest">{c("latest")}</option>
            <option value="popular">{c(templates ? "mostUsed" : "mostDownloaded")}</option>
          </select>
        </label>
      </div>
      {!results.length && <p>{c("empty")}</p>}
      <div className="grid">
        {results.map((item) => (
          <Card key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
}
export function Detail({ item: i, back }: { item: Item; back: string }) {
  const [copied, set] = useState(""),
    { name: credit } = useCredit(i);
  const template = i.type === "template",
    date = new Date(i.approvedAt);
  return (
    <div className="detail">
      <a className="muted" href={back}>
        <Icon name="back" />
        {template ? c("find") : c("works")}
      </a>
      <div className="columns">
        <article>
          <div className="byline">
            <div className="meta">
              {c(i.type)} · {languageName(i.language)}
            </div>
            <h1>{i.title}</h1>
            <p className="meta">
              <Credit item={i} />
              {Number.isFinite(date.getTime()) &&
                " · " + date.toLocaleDateString(document.documentElement.lang, { dateStyle: "long" })}
            </p>
          </div>
          <Markdown text={i.description} />
          {template ? (
            <figure>
              <Art item={i} />
              {i.shape?.preview && <figcaption>{c("first")}</figcaption>}
            </figure>
          ) : (
            i.screenshots.map((src, n) => (
              <img className="shot" key={n} src={src} referrerPolicy="no-referrer" alt={i.title} />
            ))
          )}
          {!!i.shape?.chapterList.length && (
            <section className="chapters">
              <h2>{t("tzgq.ui.chapters")}</h2>
              {i.shape.chapterList.map((ch, n) => (
                <div key={n}>
                  <span>{String(n + 1).padStart(2, "0")}</span>
                  {ch.name}
                  <span>{c("quests", { count: ch.quests })}</span>
                </div>
              ))}
            </section>
          )}
        </article>
        <aside>
          <div className="box">
            {template ? (
              reusable(i) && (
                <>
                  <a className="btn solid" href={useLink(i)}>
                    {c("use")}
                    <Icon name="arrow" />
                  </a>
                  <p>{c("copyInfo")}</p>
                </>
              )
            ) : (
              <Downloads item={i} />
            )}
            <div className="links">
              {i.downloads.backup && (
                <a href={i.downloads.backup} download>
                  {c("backup")}
                </a>
              )}
              <button
                className="muted"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    set(t("ui.copied"));
                  } catch {
                    set(location.href);
                  }
                }}
              >
                <Icon name="link" />
                {c("copy")}
              </button>
              <Favorite id={i.id} title={i.title} />
            </div>
            {copied && <small role="status">{copied}</small>}
            <Counts item={i} all />
          </div>
          <dl>
            <div>
              <dt>{c("license")}</dt>
              <dd>{licenseName(i.license)}</dd>
            </div>
            {i.shape && (
              <div>
                <dt>{c("size")}</dt>
                <dd>{scale(i)}</dd>
              </div>
            )}
            <div>
              <dt>{c("addons")}</dt>
              <dd>
                {!i.requiredAddons.length && c("vanilla")}
                {i.requiredAddons.map((a, n) => (
                  <div key={n}>
                    {a.url ? (
                      <a href={a.url} target="_blank" rel="nofollow noopener noreferrer">
                        {a.name} · {new URL(a.url).hostname}
                        <Icon name="external" />
                      </a>
                    ) : (
                      a.name
                    )}
                  </div>
                ))}
              </dd>
            </div>
            {i.hasScripts && (
              <div>
                <dt>{c("scripts")}</dt>
                <dd>{c("scriptInfo")}</dd>
              </div>
            )}
          </dl>
          {template && reusable(i) && i.license !== "CC0" && (
            <p className="credit">{c("attribution", { author: credit, title: i.title })}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
