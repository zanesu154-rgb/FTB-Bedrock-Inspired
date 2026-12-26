import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Captcha } from "../community/Captcha";
import { uiText as t } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import { publicUrl } from "../publicUrl";
import { downloadFile } from "../ui/download";
import { accountApi, type Purpose } from "./api";
import { codeOf, forgetAccount, markSignedIn, refreshAccount, setAccount, useAccount } from "./session";
import "./account.css";

/** Which page the parts are on. The editor also waits for its last save before it leaves for Discord. */
export const AccountPage = createContext<{ page: "editor" | "community"; locale: SiteLocale; settle?: () => Promise<void> }>({ page: "community", locale: "en_US" });
function useLeave() {
  const { page, settle } = useContext(AccountPage);
  return async (purpose: Purpose) => {
    await settle?.();
    location.assign(accountApi.discord(purpose, page));
  };
}

const known = new Set(["network", "rate_limited", "email_wait", "email_daily_limit", "email_failed", "email_unavailable", "invalid_email",
  "captcha_failed", "code_wrong", "code_expired", "account_disabled", "identity_taken", "already_linked", "other_account", "last_method",
  "invalid_name", "too_large", "storage_full", "unreadable", "signed_out", "name_required", "favorites_full", "claim_taken", "claim_yours", "not_found", "upstream_failed", "choose_submissions"]);
export const problemText = (code: string) => t("account.error." + (known.has(code) ? code : "unavailable"));

/** The words the service puts in ?account= after Discord. */
const results: Record<string, { view: "backups" | "account"; error?: string; note?: string }> = {
  new: { view: "backups", note: "account.signedIn" }, ok: { view: "backups", note: "account.signedIn" },
  added: { view: "account", note: "account.linked" }, confirmed: { view: "account", note: "account.confirmed" },
  taken: { view: "account", error: "identity_taken" }, linked: { view: "account", error: "already_linked" }, other: { view: "account", error: "other_account" },
  verify: { view: "account", note: "account.confirmFirst" }, signed_out: { view: "backups", error: "signed_out" },
  disabled: { view: "backups", error: "account_disabled" }, busy: { view: "backups", error: "rate_limited" },
  cancelled: { view: "backups", note: "account.cancelled" }, failed: { view: "backups", error: "discord" }, unavailable: { view: "backups", error: "unavailable" },
};
export type AccountView = { view: "backups" | "account"; error?: string; note?: string };
export function returnedView(): AccountView | null {
  const url = new URL(location.href), result = url.searchParams.get("account");
  if (result === null) return null;
  url.searchParams.delete("account");
  history.replaceState(history.state, "", url);
  // Known before the first answer, so leaving this page at once does not lose it.
  if (result === "ok" || result === "new") markSignedIn();
  return Object.hasOwn(results, result) ? results[result] : { view: "backups" };
}
export const messageOf = ({ error, note }: AccountView) => error === "discord" ? t("account.error.discord") : error ? problemText(error) : note ? t(note) : "";

/** Runs one request at a time for a view and keeps its message. */
export function useJobs(first: AccountView = { view: "account" }) {
  const [text, say] = useState(() => messageOf(first)), [alarm, setAlarm] = useState(!!first.error), [busy, setBusy] = useState(false);
  const jobs = useRef(0);
  const act = (job: () => Promise<unknown>) => {
    jobs.current++;
    setBusy(true);
    void job().then(() => undefined, error => {
      const code = codeOf(error);
      if (code === "signed_out") setAccount(null);
      setAlarm(true);
      say(error instanceof Error && !("code" in error) ? t("account.error.restore") : problemText(code));
    }).finally(() => { if (!--jobs.current) setBusy(false); });
  };
  return {
    busy, act,
    clearly: (job: () => Promise<unknown>) => { say(""); setAlarm(false); act(job); },
    say: (words: string) => { setAlarm(false); say(words); },
    message: text && <p role={alarm ? "alert" : "status"} className="account-message">{text}</p>,
  };
}

/** Address, then six digits. Linking and confirming use the same two steps. */
function EmailCode({ purpose, busy, act, done, onChallenge }: {
  purpose: Purpose; busy: boolean; act: (job: () => Promise<unknown>) => void; done: () => Promise<unknown>; onChallenge?: (open: boolean) => void;
}) {
  const { locale } = useContext(AccountPage);
  const [email, setEmail] = useState(""), [answer, setAnswer] = useState(""), [attempt, retry] = useState(0);
  const [challenge, setChallenge] = useState(""), [code, setCode] = useState(""), [wait, setWait] = useState(0);
  const tried = useRef("");
  useEffect(() => onChallenge?.(purpose === "login" && !challenge), [challenge, onChallenge, purpose]);
  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const send = () => act(async () => {
    try {
      const sent = await accountApi.sendCode({ purpose, locale, email: purpose === "confirm" ? undefined : email, captcha: answer || undefined });
      setChallenge(sent.challenge); setCode(""); tried.current = ""; setWait(60);
    } finally { setAnswer(""); retry(n => n + 1); }
  });
  const verify = (value: string) => {
    if (value.length !== 6 || tried.current === value) return;
    tried.current = value;
    act(async () => { await accountApi.verifyCode(challenge, value); await done(); });
  };
  if (challenge) return <div className="account-step">
    <p>{purpose === "confirm" ? t("account.codeSentOwn") : t("account.codeSent", { email: email.trim() })}</p>
    <label className="field">{t("account.code")}
      <input className="account-code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy}
        onChange={event => { const value = event.target.value.replace(/\D/g, "").slice(0, 6); setCode(value); verify(value); }} />
    </label>
    <p className="field-hint">{t("account.codeHint")}</p>
    <div className="account-row">
      <button type="button" className="ghost" disabled={busy || wait > 0} onClick={() => { setChallenge(""); setCode(""); if (purpose === "confirm") send(); }}>
        {wait > 0 ? t("account.resendIn", { n: wait }) : t("account.resend")}</button>
      {code.length === 6 && <button type="button" className="modal-action" disabled={busy} onClick={() => { tried.current = ""; verify(code); }}>{t("ui.confirm")}</button>}
    </div>
  </div>;
  if (purpose === "confirm") return <button type="button" className="modal-action" disabled={busy} onClick={send}>{t("account.confirmEmail")}</button>;
  return <div className="account-step">
    <label className="field">{t("account.email")}
      <input type="email" autoComplete="email" inputMode="email" maxLength={254} value={email} disabled={busy} onChange={event => setEmail(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (email.trim() && (purpose !== "login" || answer)) send(); } }} />
    </label>
    {purpose === "login" && <Captcha key={attempt} set={setAnswer} />}
    <button type="button" className="modal-action" disabled={busy || !email.trim() || (purpose === "login" && !answer)} onClick={send}>{t("account.sendCode")}</button>
  </div>;
}

export function SignIn({ busy, act, onChallenge, why = t("account.why") }: { why?: string; busy: boolean; act: (job: () => Promise<unknown>) => void; onChallenge?: (open: boolean) => void }) {
  const leaveFor = useLeave();
  const methods = useAccount(state => state.methods);
  return <>
    <p>{why}</p>
    {!methods ? <p role="status">{t("account.loading")}</p> : <>
      {methods.discord && <button type="button" className="modal-action account-wide" disabled={busy} onClick={() => act(() => leaveFor("login"))}>{t("account.discord")}</button>}
      {methods.discord && methods.email && <p className="account-or">{t("account.or")}</p>}
      {methods.email && <EmailCode purpose="login" busy={busy} act={act} done={refreshAccount} onChallenge={onChallenge} />}
      {!methods.discord && !methods.email && <p role="alert">{problemText("unavailable")}</p>}
    </>}
    <p className="field-hint">{t("account.optional")} {t("account.age")} <a href={publicUrl("privacy/")} target="_blank" rel="noreferrer">{t("account.privacy")}</a></p>
  </>;
}

export function Profile({ busy, act, say, close }: { busy: boolean; act: (job: () => Promise<unknown>) => void; say: (text: string) => void; close: () => void }) {
  const leaveFor = useLeave();
  const account = useAccount(state => state.account)!, methods = useAccount(state => state.methods);
  const [posts, setPosts] = useState(0), [choice, choose] = useState<"" | "remove" | "keep">("");
  const [bio, setBio] = useState(account.bio), [name, setName] = useState(account.name ?? ""), [step, setStep] = useState<"" | "email" | "confirm" | "delete">("");
  // These steps need a recent sign-in. The service checks it too.
  const checked = (job: () => Promise<unknown>) => act(async () => {
    const fresh = await refreshAccount();
    if (!fresh) return;
    if (fresh.verified) return job();
    setStep("confirm");
  });
  const row = (label: string, value: string | null, type: "email" | "discord", add: () => void) => <div className="account-row">
    <span>{label}{value !== null && <small>{value}</small>}</span>
    {value === null ? methods?.[type] && <button type="button" className="ghost" disabled={busy} onClick={() => checked(async () => add())}>{t("account.link")}</button>
      : account.email && account.discord && <button type="button" className="ghost" disabled={busy} onClick={() => checked(async () => { await accountApi.unlink(type); await refreshAccount(); })}>{t("account.unlink")}</button>}
  </div>;
  return <>
    <label className="field">{t("account.name")}
      <span className="account-row"><input value={name} maxLength={48} disabled={busy} onChange={event => setName(event.target.value)} />
        <button type="button" className="ghost" disabled={busy || !name.trim() || name === account.name} onClick={() => act(async () => { const next = (await accountApi.update({ name })).account; setAccount(next); setName(next.name ?? ""); say(t("account.saved")); })}>{t("account.save")}</button></span>
    </label>
    <p className="field-hint">{t("account.nameHint")}</p>
    <label className="field">{t("account.bio")}
      <textarea rows={3} value={bio} disabled={busy} aria-invalid={Array.from(bio).length > 200} onChange={event => setBio(event.target.value)} />
    </label>
    <div className="account-row"><span className="field-hint">{t("account.bioHint")} {Array.from(bio).length}/200</span>
      <button type="button" className="ghost" disabled={busy || bio === account.bio || Array.from(bio).length > 200} onClick={() => act(async () => { const next = (await accountApi.update({ bio })).account; setAccount(next); setBio(next.bio); say(t("account.saved")); })}>{t("account.save")}</button></div>
    {row(t("account.email"), account.email, "email", () => setStep("email"))}
    {row("Discord", account.discord ? t("account.linkedShort") : null, "discord", () => void leaveFor("link"))}
    {!account.email && <p className="field-hint">{t("account.addEmail")}</p>}
    {step === "email" && !account.email && <EmailCode purpose="link" busy={busy} act={act} done={async () => { await refreshAccount(); setStep(""); say(t("account.linked")); }} />}
    {step === "confirm" && <div className="account-step" role="group">
      <p>{t("account.confirmFirst")}</p>
      {account.email && methods?.email && <EmailCode purpose="confirm" busy={busy} act={act} done={async () => { await refreshAccount(); setStep(""); say(t("account.confirmed")); }} />}
      {account.discord && methods?.discord && <button type="button" className="modal-action" disabled={busy} onClick={() => act(() => leaveFor("confirm"))}>{t("account.confirmDiscord")}</button>}
    </div>}
    <div className="account-actions">
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => { await accountApi.signOut(); setAccount(null); close(); })}>{t("account.signOut")}</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => { await accountApi.signOut(true); setAccount(null); close(); })}>{t("account.signOutAll")}</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => downloadFile(await accountApi.exportData(), "btb-account.json"))}>{t("account.download")}</button>
      <a className="ghost" href={publicUrl("privacy/")} target="_blank" rel="noreferrer">{t("account.privacy")}</a>
      <button type="button" className="danger" disabled={busy} onClick={() => checked(async () => { setPosts((await accountApi.submissions()).submissions.filter(post => post.status !== "removed" && post.status !== "rejected").length); choose(""); setStep("delete"); })}>{t("account.delete")}</button>
    </div>
    {step === "delete" && <div className="account-step" role="group">
      <p>{t("account.deleteWarning")}</p>
      {posts > 0 && <fieldset className="account-choice"><legend>{t("account.deletePosts", { n: posts })}</legend>
        {(["remove", "keep"] as const).map(id => <label key={id}><input type="radio" name="posts" checked={choice === id} disabled={busy} onChange={() => choose(id)} />{t("account.deletePosts." + id)}</label>)}
        <p className="field-hint">{t("account.deletePosts.trace")}</p>
      </fieldset>}
      <button type="button" className="danger" disabled={busy || (posts > 0 && !choice)} onClick={() => act(async () => { await accountApi.remove(choice || "remove"); forgetAccount(account.id); close(); })}>{t("account.deleteNow")}</button>
    </div>}
  </>;
}

