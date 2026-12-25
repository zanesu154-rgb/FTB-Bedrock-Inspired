import type { PackedProject } from "./data";
import { packedFiles } from "./data";

export type Listed = { id: string; name: string; updatedAt: number };
export type Result = { added: number; copied: number; same: number; failed: string[] };
type Message =
  | { kind: "ready" }
  | { kind: "start"; projects: Listed[]; settings: Record<string, string> }
  | { kind: "want"; ids: string[] }
  | { kind: "project"; id: string; packed: PackedProject }
  | { kind: "stored"; id: string; result: "added" | "same" | "copied" | "failed" }
  | { kind: "end" }
  | { kind: "done" };

/** Both pages check the other's address and the one-time code, and ignore everything else. */
function channel(other: () => Window | null, site: string, code: string) {
  const origin = new URL(site).origin;
  const waiting: { kinds: string[]; resolve: (message: Message) => void }[] = [];
  const early: Message[] = [];
  const listen = (event: MessageEvent) => {
    if (event.origin !== origin || event.source !== other() || event.data?.btbMove !== code) return;
    const message = event.data.message as Message;
    const index = waiting.findIndex(entry => entry.kinds.includes(message.kind));
    if (index < 0) early.push(message);
    else waiting.splice(index, 1)[0].resolve(message);
  };
  window.addEventListener("message", listen);
  return {
    send: (message: Message, files: ArrayBuffer[] = []) => other()?.postMessage({ btbMove: code, message }, { targetOrigin: origin, transfer: files }),
    async next<K extends Message["kind"]>(timeout: number, ...kinds: K[]): Promise<Extract<Message, { kind: K }>> {
      const index = early.findIndex(message => (kinds as string[]).includes(message.kind));
      if (index >= 0) return early.splice(index, 1)[0] as Extract<Message, { kind: K }>;
      return new Promise((resolve, reject) => {
        const entry = { kinds: kinds as string[], resolve: (message: Message) => { stop(); resolve(message as Extract<Message, { kind: K }>); } };
        const give = () => { stop(); waiting.splice(waiting.indexOf(entry), 1); reject(Error("no answer")); };
        const timer = setTimeout(give, timeout);
        const closed = setInterval(() => { if (!other() || other()!.closed) give(); }, 500);
        const stop = () => { clearTimeout(timer); clearInterval(closed); };
        waiting.push(entry);
      });
    },
    close: () => window.removeEventListener("message", listen),
  };
}

const OPENING = 30000, STORING = 120000;

/** The old site's side. Call it from a click, or the browser blocks the new page. */
export async function sendProjects(site: string, projects: Listed[], settings: Record<string, string>, pack: (id: string) => Promise<PackedProject>, progress: (done: number, total: number) => void): Promise<Result> {
  const code = crypto.randomUUID();
  const page = window.open(`${site}?move=${code}`, "_blank");
  if (!page) throw Error("blocked");
  const link = channel(() => page, site, code);
  try {
    await link.next(OPENING, "ready");
    link.send({ kind: "start", projects, settings });
    const { ids } = await link.next(STORING, "want");
    const wanted = projects.filter(project => ids.includes(project.id));
    const result: Result = { added: 0, copied: 0, same: projects.length - wanted.length, failed: [] };
    for (const [index, { id, name }] of wanted.entries()) {
      progress(index, wanted.length);
      let packed: PackedProject | undefined;
      try { packed = await pack(id); } catch { /* Counted as failed below. */ }
      if (!packed) { result.failed.push(name); continue; }
      link.send({ kind: "project", id, packed }, packedFiles(packed));
      const answer = await link.next(STORING, "stored");
      if (answer.result === "failed") result.failed.push(name);
      else result[answer.result]++;
    }
    progress(wanted.length, wanted.length);
    link.send({ kind: "end" });
    await link.next(OPENING, "done").catch(() => undefined);
    return result;
  } finally { link.close(); }
}

/** The new site's side. */
export async function receiveProjects(site: string, code: string, { known, store, settings, progress }: {
  known: Record<string, number>;
  store: (packed: PackedProject) => Promise<"added" | "same" | "copied">;
  settings: (values: Record<string, string>) => void;
  progress: (done: number, total: number) => void;
}) {
  const link = channel(() => window.opener, site, code);
  try {
    link.send({ kind: "ready" });
    const start = await link.next(OPENING, "start");
    settings(start.settings);
    // A project that came over before and has not changed since is not sent again.
    const ids = start.projects.filter(({ id, updatedAt }) => known[id] !== updatedAt).map(({ id }) => id);
    link.send({ kind: "want", ids });
    const received: Record<string, number> = {};
    let done = 0;
    for (;;) {
      const message = await link.next(STORING, "project", "end");
      if (message.kind === "end") break;
      let result: "added" | "same" | "copied" | "failed" = "failed";
      try {
        if (!ids.includes(message.id) || message.packed.project.id !== message.id) throw Error("unexpected project");
        result = await store(message.packed);
        received[message.id] = start.projects.find(({ id }) => id === message.id)!.updatedAt;
      } catch (error) { console.error("Project not stored", error); }
      progress(++done, ids.length);
      link.send({ kind: "stored", id: message.id, result });
    }
    link.send({ kind: "done" });
    return received;
  } finally { link.close(); }
}
