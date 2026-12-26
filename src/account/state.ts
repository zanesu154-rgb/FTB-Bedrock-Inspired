import { create } from "zustand";
import { useEditor } from "../store/editorStore";
import { db } from "../store/db";
import { ACCOUNTS, accountApi } from "./api";
import { contentHash, fileLimit, pending, readLedger, type Ledger } from "./plan";
import { codeOf, ledgerKey, load, resumeAccount, save, setAccount, useAccount } from "./session";

type BackupState = {
  saving: boolean;
  lastSaved?: number;
  /** An error code, shown until a backup succeeds. */
  problem?: string;
  /** Names of projects that cannot be saved as they are. */
  blocked: string[];
};
export const useBackup = create<BackupState>()(() => ({ saving: false, blocked: [] }));

const idle = Number((typeof window !== "undefined" && (window as { __btbBackupDelay?: number }).__btbBackupDelay) || 60000);
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | undefined;

function schedule(delay = idle) {
  clearTimeout(timer);
  if (useAccount.getState().account?.autoBackup) timer = setTimeout(() => void backUp(), delay);
}

/** Sends every changed project. Also called by the button, which tries the refused ones again. */
export function backUp(manual = false): Promise<void> {
  return (running ??= run(manual).finally(() => { running = undefined; }));
}

async function run(manual: boolean) {
  const { account } = useAccount.getState();
  if (!account || (!manual && !account.autoBackup)) return;
  const key = ledgerKey(account.id);
  let ledger = readLedger(load(key));
  // Read again each time: a project may be deleted while another one is being sent.
  const keep = (change: (ledger: Ledger) => void) => { ledger = load(key) ? readLedger(load(key)) : ledger; change(ledger); save(key, JSON.stringify(ledger)); };
  const signedIn = () => useAccount.getState().account?.id === account.id;
  useBackup.setState({ saving: true });
  let problem: string | undefined;
  const blocked: string[] = [];
  try {
    for (const id of [...ledger.removed]) {
      await accountApi.removeProject(id);
      keep(data => { data.removed = data.removed.filter(row => row !== id); delete data.sent[id]; });
    }
    const rows = (await db.projects.toArray()).map(({ id, name, createdAt, updatedAt }) => ({ id, name, createdAt, updatedAt }));
    const waiting = new Set(pending(rows, ledger).map(row => row.id));
    for (const row of rows) {
      const old = ledger.sent[row.id];
      if (old?.problem && !waiting.has(row.id) && !manual) { problem ??= old.problem; blocked.push(row.name); }
      else if (old?.problem) waiting.add(row.id);
    }
    for (const row of rows.filter(row => waiting.has(row.id)).sort((a, b) => b.updatedAt - a.updatedAt)) {
      if (!signedIn()) return;
      const refuse = (code: string) => {
        problem = code;
        blocked.push(row.name);
        keep(data => { data.sent[row.id] = { updatedAt: row.updatedAt, problem: code }; });
      };
      let text: string;
      try { text = await useEditor.getState().backupProject(row.id); } catch { refuse("unreadable"); continue; }
      const hash = await contentHash(text);
      if (ledger.sent[row.id]?.hash !== hash) {
        if (new Blob([text]).size > fileLimit) { refuse("too_large"); continue; }
        try { await accountApi.save(row.id, text); } catch (error) {
          if (["too_large", "storage_full", "invalid_backup"].includes(codeOf(error))) { refuse(codeOf(error)); continue; }
          throw error;
        }
      }
      if (!signedIn()) return;
      // An edit made while sending has a newer time and is sent next.
      keep(data => { data.sent[row.id] = { updatedAt: row.updatedAt, hash }; });
    }
    keep(data => { if (!blocked.length) data.lastSaved = Date.now(); });
  } catch (error) {
    problem = codeOf(error);
    if (problem === "signed_out") { setAccount(null); return; }
    schedule(Math.max(idle, 5 * idle));
  } finally {
    if (signedIn()) useBackup.setState({ saving: false, problem, blocked, lastSaved: ledger.lastSaved });
    else useBackup.setState({ saving: false });
  }
}

/** Called once for the editor. People who never signed in cause no request. */
export function startAccounts() {
  if (!ACCOUNTS) return;
  useAccount.subscribe(({ account }, { account: before }) => {
    if (account?.id !== before?.id) {
      useBackup.setState({ problem: undefined, blocked: [], lastSaved: account ? readLedger(load(ledgerKey(account.id))).lastSaved : undefined });
      schedule(Math.min(idle, 5000));
    } else if (account?.autoBackup !== before?.autoBackup) schedule();
  });
  useEditor.subscribe((state, before) => {
    const { account } = useAccount.getState();
    if (!account) return;
    if (state.projects !== before.projects) {
      // Only a deletion made here counts. A browser that lost its data must not remove the copies.
      const left = new Set(state.projects.map(row => row.id));
      const gone = before.projects.filter(row => !left.has(row.id));
      if (gone.length) {
        const ledger = readLedger(load(ledgerKey(account.id)));
        ledger.removed.push(...gone.map(row => row.id).filter(id => ledger.sent[id] && !ledger.removed.includes(id)));
        save(ledgerKey(account.id), JSON.stringify(ledger));
        schedule();
      }
    }
    if (state.config !== before.config || state.lang !== before.lang || state.projects !== before.projects || state.saveStates !== before.saveStates) schedule();
  });
  window.addEventListener("online", () => { if (useBackup.getState().problem === "network") schedule(Math.min(idle, 5000)); });
  void resumeAccount();
}
