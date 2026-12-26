import { transfer } from "../whatsNew/transfers";
import { useState, useEffect } from "react";
import { Markdown } from "./Markdown";
import { Modal } from "../ui/Modal";
import { uiText as t } from "../i18n/messages";
import { siteLanguages } from "../i18n/registry";
import { useEditor } from "../store/editorStore";
import { c, licenseName } from "./labels";
import { Captcha } from "./Captcha";
import { ACCOUNTS, accountApi } from "../account/api";
import { settle } from "../account/AccountDialog";
import { AccountPage, problemText, SignIn, useJobs } from "../account/parts";
import { carry, refreshAccount, setAccount, useAccount } from "../account/session";
import { publicUrl } from "../publicUrl";
import { prepare, capture } from "./files";
import {
  validAddonUrl,
  multipart,
  metadata,
  upload,
  licenses,
  readIndex,
  historyRows,
  saveHistory,
  checkStatus,
  MiB,
  type Meta,
  type Files,
} from "./api";

function Shot({ file, remove }: { file: Blob; remove: () => void }) {
  const [src, set] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="co-bar">
      <img alt="" src={src} />
      <button type="button" onClick={remove}>
        {t("ui.delete")}
      </button>
    </div>
  );
}
export function Submit({ close, historyOnly = false }: { close: () => void; historyOnly?: boolean }) {
  const s = useEditor.getState();
  const [step, go] = useState(historyOnly ? 5 : 0),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [type, kind] = useState<Meta["type"]>("work"),
    [pc, setPC] = useState(s.bookTarget.kind !== "phone"),
    [phone, setPhone] = useState(!pc),
    [backup, setBackup] = useState(false),
    [copy, setCopy] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const [files, setFiles] = useState<Files>({}),
    [images, shots] = useState<Blob[]>([]);
  const [title, name] = useState(s.name),
    [description, describe] = useState(""),
    [author, sign] = useState(""),
    [email, contact] = useState(""),
    [language, lang] = useState<string>(s.locale),
    [preview, setPreview] = useState(false),
    [addons, requireList] = useState<{ name: string; url: string }[]>([]);
  const length = Array.from(description).length;
  const invalidAddons = addons.some((a) => !a.name.trim() || (!!a.url && !validAddonUrl(a.url)));
  const [license, permit] = useState<Meta["license"]>(licenses[0]),
    [rights, agree] = useState(false),
    [modify, allow] = useState(false);
  const [token, setToken] = useState(""),
    [attempt, reset] = useState(0),
    [progress, report] = useState(0),
    [number, success] = useState(0);
  const [history, update] = useState(historyRows);
  const work = type === "work";
  const account = useAccount((state) => state.account),
    jobs = useJobs();
  const [challenge, setChallenge] = useState(false),
    [display, setDisplay] = useState("");
  // The credit of a signed-in post is always the display name.
  const credit = account ? (account.name ?? "") : author;
  useEffect(() => {
    if (account?.email) contact((value) => value || account.email!);
    if (account && step === 6) go(0);
  }, [account?.id]);
  const [hasArt] = useState(() =>
    s.packCatalog.packs.some((p) => Object.values(p.resources).some((r) => r.icon)),
  );
  function add(list: Blob[]) {
    if (
      list.length + images.length > 4 ||
      list.some((f) => !f.size || f.size > 2 * MiB || !/^image\/(jpeg|png)$/.test(f.type))
    )
      return warn(c("limits"));
    warn("");
    shots([...images, ...list]);
  }
  async function run(job: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await job();
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (account && step === 3) {
        // Without a valid session the service asks for the check for robots.
        if (code === "captcha_failed") {
          await refreshAccount().catch(() => setAccount(null));
          return warn(problemText("signed_out"));
        }
        if (["name_required", "accounts_unavailable"].includes(code)) return warn(problemText(code));
      }
      warn(
        code === "limits"
          ? c("limits")
          : step === 3 && /^[\w-]{1,60}$/.test(code)
            ? c("failed") + " · " + code
            : c("failed"),
      );
    } finally {
      wait(false);
    }
  }
  const meta = {
    type,
    title,
    description,
    author: credit,
    language,
    license,
    contact: email.trim() || undefined,
    requiredAddons: addons.map(({ name, url }) => ({ name, url: url || undefined })),
    hasScripts: work,
  };
  async function next() {
    if (step === 0) {
      const ready = await prepare(type, pc, phone, backup, copy);
      setFiles(ready.files);
      if (!prepared) requireList(ready.addons.map((name) => ({ name, url: "" })));
      setPrepared(true);
      go(1);
    } else if (step === 1) {
      const bytes = [...Object.values(files), ...images].reduce((sum, file) => sum + file.size, 0);
      if (bytes > 30 * MiB) throw Error("limits");
      go(2);
    } else if (step === 2) {
      if (!metadata.safeParse(meta).success) return warn(c("failed"));
      go(3);
    } else if (step === 3) {
      report(0);
      try {
        const data = multipart(meta, files, images, rights, modify, account ? null : token);
        const row = await transfer(upload(data, report, !!account));
        const rows = account ? historyRows() : [{ ...row, title, status: "pending" as const }, ...historyRows()];
        update(rows);
        if (!saveHistory(rows)) warn(c("history") + " · " + c("failed"));
        success(row.issueNumber);
        go(4);
      } finally {
        setToken("");
        reset((n) => n + 1);
      }
    }
  }
  const disabled =
    busy ||
    (step === 0 && work && !pc && !phone) ||
    (step === 1 && !images.length) ||
    (step === 2 &&
      (!rights ||
        (!work && !modify) ||
        invalidAddons ||
        length > 2000 ||
        !description.trim() ||
        [title, credit].some((v) => !v.replace(/<[^>]*>/g, "").trim()))) ||
    (step === 0 && !!account && !account.name) ||
    (step === 3 && !token && !account);
  function check(label: string, value: boolean, set: (v: boolean) => void) {
    return (
      <label>
        <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
        {label}
      </label>
    );
  }
  return (
    <Modal
      title={step === 6 ? t("account.signIn") : c(step === 5 ? "mine" : "submit")}
      busy={busy}
      onClose={close}
      onSubmit={() => void run(next)}
      hideCancel={step === 4 || historyOnly}
      externalChallenge={(step === 3 && !account) || (step === 6 && challenge)}
      footer={
        <>
          {step !== 0 && step !== 4 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                warn("");
                setToken("");
                if (historyOnly) close();
                else go(step >= 5 ? 0 : step - 1);
              }}
            >
              {t("ui.back")}
            </button>
          )}
          {step === 4 ? (
            <button type="button" className="modal-action" onClick={close}>
              {t("ui.close")}
            </button>
          ) : (
            step < 5 && (
              <button className="modal-action" disabled={disabled}>
                {step === 3 ? c("submit") : t("ui.next")}
              </button>
            )
          )}
        </>
      }
    >
      <fieldset className="co-form" disabled={busy}>
        {step === 0 && (
          <>
            {account ? (
              <a href={publicUrl("community/#/mine")} target="_blank" rel="noreferrer">
                {c("mine")}
              </a>
            ) : (
              <button type="button" onClick={() => go(5)}>
                {c("history")}
              </button>
            )}
            {account?.name && <p>{t("account.postAs", { name: account.name })}</p>}
            {account && !account.name && (
              <div className="account">
                {jobs.message}
                <label className="field">
                  {t("account.name")}
                  <input maxLength={48} value={display} onChange={(e) => setDisplay(e.target.value)} />
                </label>
                <small>{t("account.nameFirst")}</small>
                <button
                  type="button"
                  disabled={jobs.busy || !display.trim()}
                  onClick={() =>
                    jobs.clearly(async () => setAccount((await accountApi.update({ name: display })).account))
                  }
                >
                  {t("account.save")}
                </button>
              </div>
            )}
            {ACCOUNTS && !account && (
              <div className="co-bar">
                <span>{t("account.postHint")}</span>
                <button
                  type="button"
                  onClick={() => {
                    carry("btb.posting", "1");
                    jobs.clearly(refreshAccount);
                    go(6);
                  }}
                >
                  {t("account.signIn")}
                </button>
              </div>
            )}
            <label className="field">
              {c("type")}
              <select
                value={type}
                onChange={(e) => {
                  kind(e.target.value as Meta["type"]);
                  permit(e.target.value === "template" ? licenses[1] : licenses[0]);
                  agree(false);
                  allow(false);
                }}
              >
                {["work", "template"].map((k) => (
                  <option key={k} value={k}>
                    {c(k)}
                  </option>
                ))}
              </select>
            </label>
            {work ? (
              <>
                {check(t("ui.desktop"), pc, setPC)}
                {check(t("ui.phone"), phone, setPhone)}
                {check(c("backup"), backup, setBackup)}
              </>
            ) : (
              c("backup")
            )}
            {hasArt && (
              <>
                {c("risk")}
                {check(c("safe"), !copy, (v) => setCopy(!v))}
              </>
            )}
            <small>{c("limits")}</small>
          </>
        )}
        {step === 1 && (
          <>
            {Object.entries(files).map(([k, f]) => (
              <small key={k}>
                {k === "backup" ? c("backup") : t(k === "mcaddon_pc" ? "ui.desktop" : "ui.phone")} ·{" "}
                {(f.size / MiB).toFixed(2)} MiB
              </small>
            ))}
            <label className="field">
              {c("shots")} (1–4)
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg"
                disabled={images.length === 4}
                onChange={(e) => {
                  add(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              disabled={images.length === 4}
              onClick={() => void run(async () => add([await capture()]))}
            >
              {c("capture")}
            </button>
            {images.map((file, i) => (
              <Shot key={i} file={file} remove={() => shots(images.filter((_, n) => i !== n))} />
            ))}
          </>
        )}
        {step === 2 && (
          <>
            <label className="field">
              {t("ui.title")}
              <input required maxLength={100} value={title} onChange={(e) => name(e.target.value)} />
            </label>
            <div>
              <div className="co-bar">
                <span>
                  {t("ui.description")} · {length}/2000
                </span>
                <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
                  {t("ui.edit")}
                </button>
                <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
                  {c("preview")}
                </button>
              </div>
              {preview ? (
                <Markdown text={description} />
              ) : (
                <textarea
                  aria-label={t("ui.description")}
                  required
                  value={description}
                  aria-invalid={length > 2000}
                  onChange={(e) => describe(e.target.value)}
                />
              )}
            </div>
            <label className="field">
              {t("ui.language")}
              <select value={language} onChange={(e) => lang(e.target.value)}>
                {siteLanguages.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {c("author")}
              <input
                required
                maxLength={80}
                readOnly={!!account}
                value={credit}
                onChange={(e) => sign(e.target.value)}
              />
            </label>
            <label className="field">
              {c("email")}
              <input type="email" maxLength={254} value={email} onChange={(e) => contact(e.target.value)} />
            </label>
            <section>
              <div className="co-bar">
                {c("addons")}
                <button
                  type="button"
                  disabled={addons.length >= 50}
                  onClick={() => requireList([...addons, { name: "", url: "" }])}
                >
                  {t("ui.add")}
                </button>
              </div>
              {addons.map((a, i) => (
                <div className="co-bar" key={i}>
                  <label>
                    {t("ui.name")}
                    <input
                      required
                      maxLength={100}
                      value={a.name}
                      onChange={(e) =>
                        requireList(addons.map((v, j) => (i === j ? { ...v, name: e.target.value } : v)))
                      }
                    />
                  </label>
                  <label>
                    {c("url")}
                    <input
                      type="url"
                      value={a.url}
                      aria-invalid={!!a.url && !validAddonUrl(a.url)}
                      onChange={(e) =>
                        requireList(
                          addons.map((v, j) => (i === j ? { ...v, url: e.target.value.trim() } : v)),
                        )
                      }
                    />
                  </label>
                  <button type="button" onClick={() => requireList(addons.filter((_, j) => i !== j))}>
                    {t("ui.delete")}
                  </button>
                </div>
              ))}
              {addons.some((a) => a.url && !validAddonUrl(a.url)) && <p role="alert">{c("hosts")}</p>}
            </section>
            <label className="field">
              {c("license")}
              <select value={license} onChange={(e) => permit(e.target.value as Meta["license"])}>
                {licenses.slice(work ? 0 : 1).map((k) => (
                  <option key={k} value={k}>
                    {licenseName(k)}
                  </option>
                ))}
              </select>
            </label>
            {check(c("rights"), rights, agree)}
            {!work && check(c("modify"), modify, allow)}
          </>
        )}
        {step === 3 && (
          <>
            <p>
              {title} · {credit} · {licenseName(license)}
            </p>
            {!account && <Captcha key={attempt} set={setToken} />}
            {busy && <progress max="100" value={progress} />}
          </>
        )}
        {step === 4 && (
          <strong>
            {c("sent")} · #{number}
          </strong>
        )}
        {step === 6 && (
          <AccountPage.Provider value={{ page: "editor", locale: s.siteLocale, settle }}>
            <div className="account">
              {jobs.message}
              <SignIn busy={jobs.busy} act={jobs.clearly} onChallenge={setChallenge} why={t("account.whyCommunity")} />
            </div>
          </AccountPage.Provider>
        )}
        {step === 5 &&
          (!history.length
            ? c("empty")
            : history.map((row) => (
                <div key={row.id}>
                  #{row.issueNumber} · {row.title} · {c(row.status)}
                  <button
                    type="button"
                    onClick={() =>
                      void run(async () => {
                        const status = await checkStatus(row.id).catch(async (error) => {
                          if ((await readIndex()).some((i) => i.id === row.id)) return "approved" as const;
                          throw error;
                        });
                        const rows = historyRows().map((h) => (h.id === row.id ? { ...h, status } : h));
                        saveHistory(rows);
                        update(rows);
                      })
                    }
                  >
                    {c("status")}
                  </button>
                </div>
              )))}
      </fieldset>
      {busy && step !== 3 && <progress />}
      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
