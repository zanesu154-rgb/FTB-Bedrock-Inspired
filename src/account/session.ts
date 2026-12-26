import { create } from "zustand";
import { accountApi, AccountError, type Account, type Methods } from "./api";

/** Who is signed in. The community page uses this too, so it must not load the editor. */
type Session = { account: Account | null; methods?: Methods };
export const useAccount = create<Session>()(() => ({ account: null }));

const signedInKey = "btb.account";
export const ledgerKey = (id: string) => "btb.backup." + id;
export const save = (key: string, value: string | null) => {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* Private browsing can deny access. */ }
};
export const load = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

export const codeOf = (error: unknown) => error instanceof AccountError ? error.code : "network";

export function setAccount(account: Account | null) {
  save(signedInKey, account ? "1" : null);
  useAccount.setState({ account });
}
export async function refreshAccount() {
  const { methods, account } = await accountApi.me();
  useAccount.setState({ methods });
  setAccount(account);
  return account;
}
export const markSignedIn = () => save(signedInKey, "1");
/** People who never signed in cause no request. */
export const resumeAccount = async () => load(signedInKey) ? refreshAccount().catch(() => null) : null;

export function forgetAccount(id: string) {
  save(ledgerKey(id), null);
  setAccount(null);
}

/** Survives the trip to Discord and back, in this tab only. */
export const carry = (key: string, value: string | null) => {
  try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value); } catch { /* Then the person starts again by hand. */ }
};
export const carried = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };
