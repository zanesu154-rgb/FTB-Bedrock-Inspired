import { useEffect, useState } from "react";
import { create } from "zustand";
import { ACCOUNTS, accountApi, type Post } from "../account/api";
import { AccountPage, problemText, Profile, SignIn, useJobs, type AccountView } from "../account/parts";
import { carried, carry, codeOf, refreshAccount, resumeAccount, setAccount, useAccount } from "../account/session";
import { uiText as t } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import { checkStatus, historyRows, saveHistory, type Item } from "./api";
import { c } from "./labels";

/** docs/spec/accounts.md §13. Everything here is extra: when the service is away, browsing and downloads go on. */
type People = {
  names: Record<string, string>;
  owners: Record<string, string>;
  favorites: { id: string; title: string }[] | null;
  note: string;
};
export const usePeople = create<People>()(() => ({ names: {}, owners: {}, favorites: null, note: "" }));
const say = (note: string) => usePeople.setState({ note });
const wanted = "btb.favorite", back = "btb.return";

async function loadFavorites() {
  usePeople.setState({ favorites: (await accountApi.favorites()).favorites });
}
/** After any sign-in: finish what the person was doing. */
async function signedIn() {
  const id = carried(wanted), hash = carried(back);
  carry(wanted, null);
  carry(back, null);
  try {
    if (id) await accountApi.favorite(id, true);
    await loadFavorites();
    if (id) say(t("account.favorited"));
  } catch (error) { say(problemText(codeOf(error))); }
  location.hash = hash || "#/mine";
}
export function startPeople(returned: AccountView | null) {
  if (!ACCOUNTS) return;
  accountApi.authors().then(({ items, names }) => usePeople.setState({ owners: items, names }), () => undefined);
  if (returned) {
    void refreshAccount().then(account => { if (account && returned.note === "account.signedIn") return signedIn(); }).catch(() => undefined);
  } else void resumeAccount().then(account => { if (account) return loadFavorites(); }).catch(() => undefined);
}
export function askToSignIn(favorite?: string) {
  carry(back, location.hash);
  carry(wanted, favorite ?? null);
  location.hash = "#/account";
}

export function useCredit(item: Item) {
  const owner = usePeople(state => state.owners[item.id]), name = usePeople(state => owner ? state.names[owner] : undefined);
  return { owner: name && owner, name: name ?? item.author };
}
export function Credit({ item }: { item: Item }) {
  const { owner, name } = useCredit(item);
  return owner ? <a href={"#/u/" + owner}>{name}</a> : <>{name}</>;
}

export function Favorite({ id, title }: { id: string; title: string }) {
  const account = useAccount(state => state.account), favorites = usePeople(state => state.favorites);
  const [busy, wait] = useState(false);
  if (!ACCOUNTS) return null;
  const on = !!favorites?.some(row => row.id === id);
  return <button type="button" className="favorite" aria-pressed={on} aria-label={t(on ? "account.unfavorite" : "account.favorite")} title={t(on ? "account.unfavorite" : "account.favorite")}
    disabled={busy} onClick={async () => {
      if (!account) return askToSignIn(id);
      wait(true);
      say("");
      try {
        await accountApi.favorite(id, !on);
        const rows = usePeople.getState().favorites ?? [];
        usePeople.setState({ favorites: on ? rows.filter(row => row.id !== id) : [{ id, title }, ...rows] });
      } catch (error) {
        if (codeOf(error) === "signed_out") { setAccount(null); askToSignIn(id); } else say(problemText(codeOf(error)));
      } finally { wait(false); }
    }}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M6 3h12v18l-6-5-6 5Z" /></svg>
  </button>;
}
export function Toast() {
  const note = usePeople(state => state.note);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => say(""), 6000);
    return () => clearTimeout(id);
  }, [note]);
  return <div role="status" className="toast" hidden={!note}>{note}</div>;
}

/** The right end of the top bar. */
export function Me() {
  const account = useAccount(state => state.account);
  if (!ACCOUNTS) return null;
  if (!account) return <a href="#/account" onClick={event => { event.preventDefault(); askToSignIn(); }}>{t("account.signIn")}</a>;
  const name = account.name ?? account.email ?? "Discord";
  const close = (event: React.MouseEvent) => event.currentTarget.closest("details")?.removeAttribute("open");
  return <details className="me" onClick={event => event.stopPropagation()}>
    <summary aria-label={t("account.account") + " · " + name}><span aria-hidden="true">{Array.from(name)[0].toUpperCase()}</span></summary>
    <div onClick={close}>
      <strong>{name}</strong>
      <a href="#/mine">{c("mine")}</a>
      <a href="#/favorites">{t("account.favorites")}</a>
      <a href="#/account">{t("account.account")}</a>
      <button type="button" onClick={() => void accountApi.signOut().then(() => { setAccount(null); usePeople.setState({ favorites: null }); location.hash = "#/templates"; }, error => say(problemText(codeOf(error))))}>{t("account.signOut")}</button>
    </div>
  </details>;
}

export function SignInPage({ start, locale }: { start: AccountView | null; locale: SiteLocale }) {
  const account = useAccount(state => state.account);
  const { busy, act, clearly, say: tell, message } = useJobs(start ?? undefined);
  const [loaded, ready] = useState(false);
  useEffect(() => act(async () => { try { await refreshAccount(); } finally { ready(true); } }), []);
  // Signing in with a code happens here, without leaving the page.
  const [was] = useState(account);
  useEffect(() => { if (loaded && account && !was && !start) void signedIn(); }, [account?.id]);
  return <section className="account-page">
    <h1>{t(account ? "account.account" : "account.signIn")}</h1>
    <div className="account">
      {message}
      <AccountPage.Provider value={{ page: "community", locale }}>
        {account ? <Profile busy={busy} act={clearly} say={tell} close={() => { usePeople.setState({ favorites: null }); location.hash = "#/templates"; }} />
          : loaded ? <SignIn busy={busy} act={clearly} why={t("account.whyCommunity")} /> : <p role="status">{t("account.loading")}</p>}
      </AccountPage.Provider>
    </div>
  </section>;
}

const day = (at: number) => new Date(at).toLocaleDateString(document.documentElement.lang, { dateStyle: "medium" });
export function Mine({ items }: { items: Item[] }) {
  const account = useAccount(state => state.account);
  const { busy, act, clearly, say: tell, message } = useJobs();
  const [data, setData] = useState<{ submissions: Post[]; claims: string[] }>(), [local, setLocal] = useState(historyRows);
  const [asking, ask] = useState(""), [note, setNote] = useState("");
  useEffect(() => { setData(undefined); if (account) act(async () => setData(await accountApi.submissions())); }, [account?.id]);
  const others = local.filter(row => !data?.submissions.some(post => post.id === row.id));
  const published = (id: string) => items.find(item => item.id === id);
  const title = (id: string, name: string) => published(id) ? <a href={"#/item/" + id}>{name}</a> : name;
  return <section className="posts">
    <h1>{c("mine")}</h1>
    {message}
    {!account ? <div className="account-row"><span>{t("account.postHint")}</span><button type="button" className="btn" onClick={() => askToSignIn()}>{t("account.signIn")}</button></div>
      : !data ? busy && <progress /> : <>
        {!data.submissions.length && <p>{t("account.noPosts")} <a href="../?community=submit">{c("submit")}</a></p>}
        {data.submissions.map(row => <article key={row.id}>
          <div><h2>{title(row.id, row.title)}</h2>
            <p className="meta">{[row.status ? c(row.status) : t("account.statusUnknown"), day(row.at), published(row.id)?.stats && c("downloads", { count: published(row.id)!.stats!.downloads }),
              published(row.id)?.stats?.uses !== undefined && c("uses", { count: published(row.id)!.stats!.uses })].filter(Boolean).join(" · ")}</p></div>
          {(row.status === "pending" || row.status === "approved") && asking !== row.id && <button type="button" className="btn" disabled={busy} onClick={() => ask(row.id)}>{t(row.status === "pending" ? "account.withdraw" : "account.takeDown")}</button>}
          {asking === row.id && <div className="confirm" role="group">
            <p>{t(row.status === "pending" ? "account.withdrawWarning" : "account.takeDownWarning")}</p>
            <button type="button" className="btn" disabled={busy} onClick={() => ask("")}>{t("ui.cancel")}</button>
            <button type="button" className="btn danger" disabled={busy} onClick={() => clearly(async () => {
              const { status } = await accountApi.withdraw(row.id);
              ask("");
              setData({ ...data, submissions: data.submissions.map(post => post.id === row.id ? { ...post, status } : post) });
              tell(t("account.withdrawn"));
            })}>{t(row.status === "pending" ? "account.withdraw" : "account.takeDown")}</button>
          </div>}
        </article>)}
      </>}
    {(!account || data) && others.length > 0 && <>
      <h2>{t("account.localPosts")}</h2>
      <p className="meta">{t("account.localPostsHint")}</p>
      {others.map(row => <article key={row.id}>
        <div><h2>{title(row.id, row.title)}</h2><p className="meta">#{row.issueNumber} · {c(row.status)}</p></div>
        <button type="button" className="btn" disabled={busy} onClick={() => clearly(async () => {
          const status = await checkStatus(row.id);
          const rows = historyRows().map(post => post.id === row.id ? { ...post, status } : post);
          saveHistory(rows);
          setLocal(rows);
        })}>{c("status")}</button>
        {account && (data?.claims.includes(row.id) ? <span className="meta">{t("account.claimSent")}</span>
          : asking !== row.id && <button type="button" className="btn" disabled={busy} onClick={() => { setNote(""); ask(row.id); }}>{t("account.claim")}</button>)}
        {account && asking === row.id && <div className="confirm" role="group">
          <label className="field">{t("account.claimNote")}
            <textarea rows={3} value={note} aria-invalid={Array.from(note).length > 200} onChange={event => setNote(event.target.value)} /></label>
          <button type="button" className="btn" disabled={busy} onClick={() => ask("")}>{t("ui.cancel")}</button>
          <button type="button" className="btn solid" disabled={busy || Array.from(note).length > 200} onClick={() => clearly(async () => {
            await accountApi.claim(row.id, note);
            ask("");
            setData({ ...data!, claims: [...data!.claims, row.id] });
          })}>{t("account.claim")}</button>
        </div>}
      </article>)}
    </>}
  </section>;
}

export function Favorites({ items, card }: { items: Item[]; card: (item: Item) => React.ReactNode }) {
  const account = useAccount(state => state.account), favorites = usePeople(state => state.favorites);
  const { act, busy, message } = useJobs();
  useEffect(() => { if (account) act(loadFavorites); }, [account?.id]);
  const gone = favorites?.filter(row => !items.some(item => item.id === row.id)) ?? [];
  return <section className="posts">
    <h1>{t("account.favorites")}</h1>
    {message}
    {!account ? <div className="account-row"><span>{t("account.favoriteHint")}</span><button type="button" className="btn" onClick={() => askToSignIn()}>{t("account.signIn")}</button></div>
      : !favorites ? busy && <progress /> : <>
        {!favorites.length && <p>{t("account.noFavorites")}</p>}
        <div className="grid">{favorites.map(row => items.find(item => item.id === row.id)).filter(item => !!item).map(card)}</div>
        {gone.map(row => <article key={row.id}><div><h2>{row.title}</h2><p className="meta">{c("removed")}</p></div><Favorite {...row} /></article>)}
      </>}
  </section>;
}

export function Author({ id, items, card }: { id: string; items: Item[]; card: (item: Item) => React.ReactNode }) {
  const { act, busy, message } = useJobs();
  const [author, setAuthor] = useState<{ name: string; bio: string; items: string[] }>();
  useEffect(() => act(async () => setAuthor(await accountApi.author(id))), [id]);
  if (!author) return <section className="posts">{busy ? <progress /> : message}</section>;
  return <section className="posts">
    <h1>{author.name}</h1>
    {author.bio && <p className="bio">{author.bio}</p>}
    <div className="grid">{items.filter(item => author.items.includes(item.id)).map(card)}</div>
  </section>;
}
