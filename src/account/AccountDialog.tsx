import { useEffect, useState, type ReactNode } from "react";
import { uiText as t } from "../i18n/messages";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { Switch } from "../ui/Switch";
import { transfer } from "../whatsNew/transfers";
import { accountApi, type CloudBackups } from "./api";
import { AccountPage, problemText, Profile, SignIn, useJobs, type AccountView } from "./parts";
import { refreshAccount, setAccount, useAccount } from "./session";
import { backUp, useBackup } from "./state";

const size = (bytes: number) => bytes < 1024 ** 2 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1024 ** 2).toFixed(1) + " MB";
const useDate = () => {
  const tag = useEditor(state => state.siteLocale).replace("_", "-");
  return (at: number, time = true) => new Date(at).toLocaleString(tag, { month: "short", day: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) });
};

/** The last edit may still be on its way to the browser's storage. */
export async function settle() {
  for (let i = 0; i < 40 && useEditor.getState().saveStates[useEditor.getState().projectId ?? ""] === "saving"; i++) await new Promise(done => setTimeout(done, 100));
}

function Backups({ busy, act, close }: { busy: boolean; act: (job: () => Promise<unknown>) => void; close: () => void }) {
  const account = useAccount(state => state.account), { saving, lastSaved, problem, blocked } = useBackup();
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

export function AccountDialog({ start, close }: { start: AccountView; close: () => void }) {
  const account = useAccount(state => state.account);
  const [view, setView] = useState(start.view), [loaded, setLoaded] = useState(false), [challenge, setChallenge] = useState(false);
  const { busy, act, clearly, say, message } = useJobs(start);
  const locale = useEditor(state => state.siteLocale);
  useEffect(() => act(async () => { try { await refreshAccount(); } finally { setLoaded(true); } }), []);
  let body: ReactNode;
  if (account) body = <>
    <div className="segments" role="group">
      {(["backups", "account"] as const).map(id => <button key={id} type="button" aria-pressed={view === id} onClick={() => { say(""); setView(id); }}>{t(id === "backups" ? "account.backups" : "account.account")}</button>)}
    </div>
    {view === "backups" ? <Backups busy={busy} act={act} close={close} /> : <Profile busy={busy} act={clearly} say={say} close={close} />}
  </>;
  else body = loaded ? <SignIn busy={busy} act={clearly} onChallenge={setChallenge} /> : <p role="status">{t("account.loading")}</p>;
  // hCaptcha opens its challenge outside the dialog, and switching the dialog's mode would reset it.
  return <Modal title={t(account ? view === "backups" ? "account.backups" : "account.account" : "account.signIn")} externalChallenge={!account && challenge}
    hideCancel onClose={close} onSubmit={event => event.preventDefault()} footer={<button type="button" className="ghost" onClick={close}>{t("ui.close")}</button>}>
    <div className="account">
      {message}
      <AccountPage.Provider value={{ page: "editor", locale, settle }}>{body}</AccountPage.Provider>
    </div>
  </Modal>;
}

/** Two lines of the main menu. */
export function AccountMenu({ open }: { open: (view: AccountView) => void }) {
  const account = useAccount(state => state.account), { saving, lastSaved, problem } = useBackup();
  const date = useDate();
  const run = (view: AccountView) => (event: React.MouseEvent) => { event.currentTarget.closest("details")?.removeAttribute("open"); open(view); };
  if (!account) return <button type="button" onClick={run({ view: "backups" })}>{t("account.menu")}</button>;
  return <>
    <button type="button" onClick={run({ view: "backups" })}>{t("account.backups")}
      <small data-problem={!!problem || undefined}>{saving ? t("account.saving") : problem ? t("account.problem") : !account.autoBackup ? t("account.off") : lastSaved ? date(lastSaved) : ""}</small></button>
    <button type="button" onClick={run({ view: "account" })}>{t("account.account")}<small>{account.name ?? account.email ?? "Discord"}</small></button>
  </>;
}
