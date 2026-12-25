import { useEffect, useRef, useState, type ReactNode } from "react";
import { Captcha } from "../community/Captcha";
import { uiText as t } from "../i18n/messages";
import { publicUrl } from "../publicUrl";
import { useEditor } from "../store/editorStore";
import { downloadFile } from "../ui/download";
import { Modal } from "../ui/Modal";
import { Switch } from "../ui/Switch";
import { transfer } from "../whatsNew/transfers";
import { accountApi, type CloudBackups, type Purpose } from "./api";
import { backUp, codeOf, forgetAccount, refreshAccount, setAccount, useAccount } from "./state";

const known = new Set(["network", "rate_limited", "email_wait", "email_daily_limit", "email_failed", "email_unavailable", "invalid_email",
  "captcha_failed", "code_wrong", "code_expired", "account_disabled", "identity_taken", "already_linked", "other_account", "last_method",
  "invalid_name", "too_large", "storage_full", "unreadable", "signed_out"]);
export const problemText = (code: string) => t("account.error." + (known.has(code) ? code : "unavailable"));

const size = (bytes: number) => bytes < 1024 ** 2 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 ** 2).toFixed(1) + " MB";
const useDate = () => {
  const tag = useEditor(state => state.siteLocale).replace("_", "-");
  return (at: number, time = true) => new Date(at).toLocaleString(tag, { month: "short", day: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) });
};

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
  return Object.hasOwn(results, result) ? results[result] : { view: "backups" };
}
const messageOf = ({ error, note }: AccountView) => error === "discord" ? t("account.error.discord") : error ? problemText(error) : note ? t(note) : "";

async function leaveFor(url: string) {
  // The last edit may still be on its way to the browser's storage.
  for (let i = 0; i < 40 && useEditor.getState().saveStates[useEditor.getState().projectId ?? ""] === "saving"; i++) await new Promise(done => setTimeout(done, 100));
  location.assign(url);
}

/** Address, then six digits. Linking and confirming use the same two steps. */
function EmailCode({ purpose, busy, act, done, onChallenge }: {
  purpose: Purpose; busy: boolean; act: (job: () => Promise<unknown>) => void; done: () => Promise<unknown>; onChallenge?: (open: boolean) => void;
}) {
  const locale = useEditor(state => state.siteLocale);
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

function SignIn({ busy, act, onChallenge }: { busy: boolean; act: (job: () => Promise<unknown>) => void; onChallenge: (open: boolean) => void }) {
  const methods = useAccount(state => state.methods);
  return <>
    <p>{t("account.why")}</p>
    {!methods ? <p role="status">{t("account.loading")}</p> : <>
      {methods.discord && <button type="button" className="modal-action account-wide" disabled={busy} onClick={() => act(() => leaveFor(accountApi.discord("login")))}>{t("account.discord")}</button>}
      {methods.discord && methods.email && <p className="account-or">{t("account.or")}</p>}
      {methods.email && <EmailCode purpose="login" busy={busy} act={act} done={refreshAccount} onChallenge={onChallenge} />}
      {!methods.discord && !methods.email && <p role="alert">{problemText("unavailable")}</p>}
    </>}
    <p className="field-hint">{t("account.optional")} {t("account.age")} <a href={publicUrl("privacy/")} target="_blank" rel="noreferrer">{t("account.privacy")}</a></p>
  </>;
}

function Backups({ busy, act, close }: { busy: boolean; act: (job: () => Promise<unknown>) => void; close: () => void }) {
  const { account, saving, lastSaved, problem, blocked } = useAccount();
  const local = useEditor(state => state.projects);
  const [data, setData] = useState<CloudBackups>(), [removing, setRemoving] = useState("");
  const date = useDate();
  const refresh = async () => setData(await accountApi.backups());
  useEffect(() => { if (!saving) act(refresh); }, [saving, lastSaved]);
  return <>
    <Switch checked={account!.autoBackup} disabled={busy}
      onChange={autoBackup => act(async () => setAccount((await accountApi.update({ autoBackup })).account))}>{t("account.auto")}</Switch>
    <p className="field-hint">{t("account.autoHint")}</p>
    <div className="account-row">
      <span role="status">{saving ? t("account.saving") : lastSaved ? t("account.lastSaved", { time: date(lastSaved) }) : t("account.notYet")}</span>
      <button type="button" className="ghost" disabled={busy || saving} onClick={() => void backUp(true)}>{t("account.saveNow")}</button>
    </div>
    {problem && !saving && <p role="alert">{problemText(problem)}{blocked.length > 0 && " " + blocked.join(", ")}</p>}
    {!data ? <p role="status">{t("account.loading")}</p> : <>
      {data.projects.map(row => <details key={row.project} className="account-project">
        <summary><strong>{row.name}</strong><small>{row.deleteAfter ? t("account.deletedOn", { date: date(row.deleteAfter, false) })
          : date(row.versions[0].at) + (local.some(project => project.id === row.project) ? "" : " · " + t("account.notHere"))}</small></summary>
        {row.versions.map(version => <div key={version.id} className="account-row">
          <span>{date(version.at)} <small>{size(version.size)}</small></span>
          <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => {
            await transfer((async () => useEditor.getState().restoreProject(await accountApi.read(row.project, version.id)))());
            close();
          })}>{t("account.restore")}</button>
        </div>)}
        {removing === row.project ? <div className="account-row"><span>{t("account.removeCopies")}</span>
          <button type="button" className="danger" disabled={busy} onClick={() => act(async () => { await accountApi.removeProject(row.project, true); setRemoving(""); await refresh(); })}>{t("ui.delete")}</button></div>
          : <button type="button" className="ghost" disabled={busy} onClick={() => setRemoving(row.project)}>{t("account.removeCopies")}</button>}
      </details>)}
      {!data.projects.length && <p>{t("account.empty")}</p>}
      <p className="field-hint">{t("account.used", { used: size(data.used), limit: size(data.limit) })} {data.used > data.limit * .9 && t("account.nearlyFull")}</p>
    </>}
    <p className="field-hint">{t("account.restoreHint")}</p>
  </>;
}

function Profile({ busy, act, say, close }: { busy: boolean; act: (job: () => Promise<unknown>) => void; say: (text: string) => void; close: () => void }) {
  const account = useAccount(state => state.account)!, methods = useAccount(state => state.methods);
  const [name, setName] = useState(account.name ?? ""), [step, setStep] = useState<"" | "email" | "confirm" | "delete">("");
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
    {row(t("account.email"), account.email, "email", () => setStep("email"))}
    {row("Discord", account.discord ? t("account.linkedShort") : null, "discord", () => void leaveFor(accountApi.discord("link")))}
    {!account.email && <p className="field-hint">{t("account.addEmail")}</p>}
    {step === "email" && !account.email && <EmailCode purpose="link" busy={busy} act={act} done={async () => { await refreshAccount(); setStep(""); say(t("account.linked")); }} />}
    {step === "confirm" && <div className="account-step" role="group">
      <p>{t("account.confirmFirst")}</p>
      {account.email && methods?.email && <EmailCode purpose="confirm" busy={busy} act={act} done={async () => { await refreshAccount(); setStep(""); say(t("account.confirmed")); }} />}
      {account.discord && methods?.discord && <button type="button" className="modal-action" disabled={busy} onClick={() => act(() => leaveFor(accountApi.discord("confirm")))}>{t("account.confirmDiscord")}</button>}
    </div>}
    <div className="account-actions">
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => { await accountApi.signOut(); setAccount(null); close(); })}>{t("account.signOut")}</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => { await accountApi.signOut(true); setAccount(null); close(); })}>{t("account.signOutAll")}</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => act(async () => downloadFile(await accountApi.exportData(), "btb-account.json"))}>{t("account.download")}</button>
      <a className="ghost" href={publicUrl("privacy/")} target="_blank" rel="noreferrer">{t("account.privacy")}</a>
      <button type="button" className="danger" disabled={busy} onClick={() => checked(async () => setStep("delete"))}>{t("account.delete")}</button>
    </div>
    {step === "delete" && <div className="account-step" role="group">
      <p>{t("account.deleteWarning")}</p>
      <button type="button" className="danger" disabled={busy} onClick={() => act(async () => { await accountApi.remove(); forgetAccount(account.id); close(); })}>{t("account.deleteNow")}</button>
    </div>}
  </>;
}

export function AccountDialog({ start, close }: { start: AccountView; close: () => void }) {
  const account = useAccount(state => state.account);
  const [view, setView] = useState(start.view), [text, say] = useState(() => messageOf(start)), [alarm, setAlarm] = useState(!!start.error);
  const [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(false), [challenge, setChallenge] = useState(false);
  const jobs = useRef(0);
  const act = (job: () => Promise<unknown>) => {
    jobs.current++;
    setBusy(true);
    void job().then(() => undefined, error => {
      const code = codeOf(error);
      if (code === "signed_out") setAccount(null);
      setAlarm(true);
      say(error instanceof Error && !("code" in error) ? t(error.message.startsWith("ui.") ? error.message : "account.error.restore") : problemText(code));
    }).finally(() => { if (!--jobs.current) setBusy(false); });
  };
  const clearly = (job: () => Promise<unknown>) => { say(""); setAlarm(false); act(job); };
  const quietly = (words: string) => { setAlarm(false); say(words); };
  useEffect(() => act(async () => { try { await refreshAccount(); } finally { setLoaded(true); } }), []);
  let body: ReactNode;
  if (account) body = <>
    <div className="segments" role="group">
      {(["backups", "account"] as const).map(id => <button key={id} type="button" aria-pressed={view === id} onClick={() => { say(""); setView(id); }}>{t(id === "backups" ? "account.backups" : "account.account")}</button>)}
    </div>
    {view === "backups" ? <Backups busy={busy} act={act} close={close} /> : <Profile busy={busy} act={clearly} say={quietly} close={close} />}
  </>;
  else body = loaded ? <SignIn busy={busy} act={clearly} onChallenge={setChallenge} /> : <p role="status">{t("account.loading")}</p>;
  // hCaptcha opens its challenge outside the dialog, and switching the dialog's mode would reset it.
  return <Modal title={t(account ? view === "backups" ? "account.backups" : "account.account" : "account.signIn")} externalChallenge={!account && challenge}
    hideCancel onClose={close} onSubmit={event => event.preventDefault()} footer={<button type="button" className="ghost" onClick={close}>{t("ui.close")}</button>}>
    <div className="account">
      {text && <p role={alarm ? "alert" : "status"} className="account-message">{text}</p>}
      {body}
    </div>
  </Modal>;
}

/** Two lines of the main menu. */
export function AccountMenu({ open }: { open: (view: AccountView) => void }) {
  const { account, saving, lastSaved, problem } = useAccount();
  const date = useDate();
  const run = (view: AccountView) => (event: React.MouseEvent) => { event.currentTarget.closest("details")?.removeAttribute("open"); open(view); };
  if (!account) return <button type="button" onClick={run({ view: "backups" })}>{t("account.menu")}</button>;
  return <>
    <button type="button" onClick={run({ view: "backups" })}>{t("account.backups")}
      <small data-problem={!!problem || undefined}>{saving ? t("account.saving") : problem ? t("account.problem") : !account.autoBackup ? t("account.off") : lastSaved ? date(lastSaved) : ""}</small></button>
    <button type="button" onClick={run({ view: "account" })}>{t("account.account")}<small>{account.name ?? account.email ?? "Discord"}</small></button>
  </>;
}
