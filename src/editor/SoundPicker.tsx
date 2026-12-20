import { transfer } from "../whatsNew/transfers";
import { useTransientError } from "../ui/useSiteNotice";
import { useEffect, useRef, useState } from "react";
import challengeUrl from "../assets/challenge.ogg?url";
import { uiText as t } from "../i18n/messages";
import { challengeId, challengeSize, soundReferences, vanillaSounds, type SoundRef } from "../schema/sounds";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { loadVanillaSound, vanillaSoundEntry } from "./vanillaSound";

const projectEvents = ["questComplete", "chapterComplete", "rewardClaimed"] as const;
const tabs = ["vanilla", "builtin", "imported"] as const;
type Tab = typeof tabs[number];
type SoundEvent = typeof projectEvents[number] | "completionSound" | "chapterSound";
const canInherit = (event: SoundEvent) => event === "completionSound" || event === "chapterSound";

function useSoundName() {
  const assets = useEditor(state => state.config.soundAssets);
  return (sound: SoundRef) => {
    if (sound.source === "silent") return t("sound.silent");
    if (sound.source === "builtin") return "challenge.ogg";
    if (sound.source === "imported" && sound.id) return assets?.[sound.id]?.name ?? sound.id;
    return sound.id;
  };
}

export function ProjectSounds() {
  const sounds = useEditor(state => state.config.sounds);
  const setSound = useEditor(state => state.setSound);
  return <fieldset className="space-y-2">
    <legend>{t("sound.settings")}</legend>
    {projectEvents.map(event => <SoundPicker key={event} event={event} value={sounds?.[event]}
      onChange={value => { if (value) setSound(event, value); }} />)}
  </fieldset>;
}

interface Props {
  event: SoundEvent;
  value?: SoundRef;
  onChange: (sound?: SoundRef) => void;
}

export function SoundPicker(props: Props) {
  const name = useSoundName();
  const project = useEditor(state => state.projectId);
  const [openProject, setOpenProject] = useState<string | null>();
  const quest = props.event === "completionSound";
  const title = t(quest ? "sound.questComplete" : "sound." + props.event);
  const fallback = canInherit(props.event) ? "sound.inherit" : props.event === "questComplete" ? "sound.legacy" : "sound.silent";
  const label = props.value ? name(props.value) : t(fallback);
  return <>
    <button className="secondary w-full text-left" type="button" data-sound-event={props.event}
      aria-haspopup="dialog" onClick={() => setOpenProject(project)}>
      <span className="block">{title}</span>
      <span className="block text-sm break-all text-[var(--muted)]">{label}</span>
    </button>
    {openProject === project && <SoundDialog {...props} title={title} close={() => setOpenProject(undefined)} />}
  </>;
}

// Browsers own the playback handle. Clear it before revoking its URL so late
// events from an old player cannot update a new preview or its error message.
function usePreview() {
  const active = useRef<HTMLAudioElement | null>(null);
  const voice = useRef<{ context: AudioContext; source: AudioBufferSourceNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  function release() {
    const audio = active.current;
    if (audio) {
      active.current = null;
      audio.pause();
      const url = audio.src;
      audio.removeAttribute("src");
      audio.load();
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    }
    const current = voice.current;
    if (!current) return;
    voice.current = null;
    try { current.source.stop(); } catch { /* Already stopped. */ }
    void current.context.close();
  }
  useEffect(() => release, []);
  function halt() {
    release();
    setPlaying(false);
  }
  function stop() {
    halt();
    setFailed(false);
    setNotice("");
  }
  function play(ref: SoundRef, bytes?: Uint8Array) {
    stop();
    const audio = new Audio();
    active.current = audio;
    function finish(error: boolean) {
      if (active.current !== audio) return;
      stop();
      setFailed(error);
    }
    audio.onended = () => finish(false);
    audio.onerror = () => finish(true);
    audio.volume = ref.volume ?? 1;
    audio.preservesPitch = false;
    audio.defaultPlaybackRate = ref.pitch ?? 1;
    audio.src = bytes ? URL.createObjectURL(new Blob([bytes.slice()], { type: "audio/ogg" })) : challengeUrl;
    audio.playbackRate = audio.defaultPlaybackRate;
    setPlaying(true);
    void audio.play().catch(() => finish(true));
  }
  async function playVanilla(ref: SoundRef) {
    stop();
    const context = new AudioContext();
    const source = context.createBufferSource();
    const gain = context.createGain();
    voice.current = { context, source };
    gain.gain.value = ref.volume ?? 1;
    source.playbackRate.value = ref.pitch ?? 1;
    source.connect(gain);
    gain.connect(context.destination);
    setPlaying(true);
    try {
      source.buffer = await loadVanillaSound(ref.id ?? "", context);
      if (voice.current?.source !== source) return false;
      source.onended = () => { if (voice.current?.source === source) stop(); };
      source.start();
      return false;
    } catch (cause) {
      if (voice.current?.source !== source) return false;
      const message = (cause as Error).message;
      stop();
      if (message === "offline" || message === "game-only") setNotice(message);
      else setFailed(true);
      return true;
    }
  }
  return { playing, failed, notice, play, playVanilla, stop, halt };
}

function UploadIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
  </svg>;
}

function SoundDialog({ title, event, value, close, onChange }: Props & { title: string; close: () => void }) {
  const config = useEditor(state => state.config);
  const files = useEditor(state => state.soundFiles);
  const name = useSoundName();
  const preview = usePreview();
  const picker = useRef<HTMLInputElement>(null);
  const initial = value ?? (event === "chapterComplete" || event === "rewardClaimed" ? { source: "silent" as const } : undefined);
  const [draft, setDraft] = useState(initial);
  const [tab, setTab] = useState<Tab>(value && value.source !== "silent" ? value.source : "vanilla");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useTransientError();
  const assets = config.soundAssets ?? {};
  const id = draft?.id;
  const imported = draft?.source === "imported";
  const bytes = imported && id ? files[id] : undefined;
  const duration = imported && id ? assets[id]?.duration : draft?.source === "builtin" ? 6.809 : undefined;
  const size = imported ? bytes?.length : draft?.source === "builtin" ? challengeSize : undefined;
  const used = soundReferences(config).filter(({ ref }) => ref.source === draft?.source && ref.id === id);
  const [supportsOgg] = useState(() => !!document.createElement("audio").canPlayType('audio/ogg; codecs="vorbis"'));
  const vanillaEntry = draft?.source === "vanilla" && id ? vanillaSoundEntry(id) : undefined;
  const vanillaReady = !!vanillaEntry && !("missing" in vanillaEntry);
  const playable = (draft?.volume ?? 1) > 0 && (
    draft?.source === "vanilla" ? vanillaReady : supportsOgg && (bytes || draft?.source === "builtin")
  );
  const [copied, setCopied] = useState("");
  const [previewFailed, setPreviewFailed] = useState("");
  async function copyCommand(eventName: string) {
    const volume = draft?.volume ?? 1;
    const pitch = draft?.pitch ?? 1;
    if (volume === 0) return;
    await navigator.clipboard.writeText(`/playsound ${eventName} @s ~ ~ ~ ${volume} ${pitch}`);
    setCopied(eventName);
  }
  async function previewCurrent() {
    if (!draft) return;
    setPreviewFailed("");
    if (draft.source !== "vanilla") {
      preview.play(draft, bytes);
      return;
    }
    const failed = await preview.playVanilla(draft);
    if (failed) setPreviewFailed(draft.id ?? "");
  }
  const choices = tab === "vanilla" ? vanillaSounds : tab === "builtin" ? [challengeId] : Object.keys(assets);
  const current = draft?.source === tab && id;
  const vanillaFailed = draft?.source === "vanilla" && !!current && (previewFailed === current || !vanillaReady);
  const canSave = current || draft?.source === "silent" || (!draft && canInherit(event));

  function choose(source?: SoundRef["source"], soundId?: string) {
    preview.stop();
    setError("");
    setCopied("");
    setPreviewFailed("");
    if (!source || source === "silent") setDraft(source ? { source } : undefined);
    else setDraft({ source, id: soundId, volume: draft?.volume ?? 1, pitch: draft?.pitch ?? 1 });
  }

  async function upload(file: File) {
    preview.stop();
    setBusy(true);
    setError("");
    try {
      choose("imported", await transfer(useEditor.getState().importSound(file)));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function remove(soundId: string) {
    preview.stop();
    try {
      useEditor.getState().removeSound(soundId);
      setDraft(initial);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return <Modal title={title} onClose={close} busy={busy} onSubmit={() => {
    if (!canSave) return;
    onChange(draft);
    close();
  }} footer={<button type="submit" data-sound="confirm" disabled={busy || !canSave} className="modal-action">{t("ui.confirm")}</button>}>
    <fieldset className="space-y-3" disabled={busy}>
      <div className="flex flex-wrap gap-2">
        {canInherit(event) && <button type="button" data-sound-id="inherit" aria-pressed={!draft}
          className={!draft ? "primary" : "secondary"} onClick={() => choose()}>{t("sound.inherit")}</button>}
        <button type="button" data-sound-id="silent" aria-pressed={draft?.source === "silent"}
          className={draft?.source === "silent" ? "primary" : "secondary"} onClick={() => choose("silent")}>{t("sound.silent")}</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabs.map(source => <button key={source} type="button" data-sound-tab={source} aria-pressed={tab === source}
          className={source === "imported" ? "secondary inline-flex items-center gap-2 aria-pressed:border-current" : tab === source ? "primary" : "ghost"} onClick={() => {
            preview.stop();
            setError("");
            setPreviewFailed("");
            setTab(source);
          }}>{source === "imported" && <UploadIcon />}{t("sound." + source)}</button>)}
      </div>
      {tab === "imported" && <div>
        <button type="button" className="secondary inline-flex items-center gap-2" disabled={busy}
          onClick={() => picker.current?.click()}>
          <UploadIcon />{t("sound.upload")}
        </button>
        <input ref={picker} hidden aria-label={t("sound.upload")} type="file" data-sound="file" accept=".ogg,audio/ogg" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }} />
      </div>}
      <div className="grid gap-1 sm:grid-cols-2 max-h-[24vh] overflow-y-auto">
        {choices.map(key => <button key={key} type="button" data-sound-id={key} aria-pressed={current === key}
          className={(current === key ? "primary" : "secondary") + " text-left break-all"}
          onClick={() => choose(tab, key)}>
          {name({ source: tab, id: key })}
          {tab === "imported" && <small className="ml-2">{key.slice(0, 8)}</small>}
        </button>)}
      </div>
      {current && draft && <>
        {duration !== undefined && <p>{size} B · {t("sound.duration")} {duration.toFixed(3)} {t("ui.sec")}</p>}
        {duration !== undefined && duration > 3 && <p className="field-hint">{t("sound.long", { name: name(draft), duration: duration.toFixed(3) })}</p>}
        <p className="break-all">{t("sound.references")} · {used.map(({ location }) => location.includes("/") ? location : t("sound." + location)).join(" · ") || t("ui.none")}</p>
        {(["volume", "pitch"] as const).map(field => <label className="field" key={field}>
          {t("sound." + field)} · {draft[field] ?? 1}
          <input type="range" data-sound={field} min={field === "volume" ? 0 : 0.5} max={field === "volume" ? 1 : 2}
            step="0.01" value={draft[field] ?? 1} onChange={event => {
              preview.halt();
              setDraft({ ...draft, [field]: event.target.valueAsNumber });
            }} />
        </label>)}
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" className="secondary" disabled={!playable || preview.playing} data-sound="preview"
            onClick={() => void previewCurrent()}>{t("sound.preview")}</button>
          <button type="button" className="ghost" disabled={!preview.playing} data-sound="stop" onClick={preview.stop}>{t("sound.stop")}</button>
          {draft.source === "vanilla" && !vanillaReady && <span className="field-hint">{t("sound.gameOnly")}</span>}
          {draft.source === "vanilla" && preview.notice === "game-only" && <span className="field-hint">{t("sound.gameOnly")}</span>}
          {vanillaFailed && current && (!vanillaReady || preview.notice === "game-only") && <button type="button" className="ghost" data-sound-copy={current}
            disabled={(draft.volume ?? 1) === 0} onClick={() => void copyCommand(current)}>{t("sound.copyCommand")}</button>}
          {imported && <button type="button" data-sound="remove" disabled={used.length > 0}
            className="danger" onClick={() => remove(current)}>{t("ui.delete")}</button>}
        </div>
      </>}
      {tab === "vanilla" && <p className="field-hint">{t("sound.vanillaSource")}</p>}
      {copied && <p role="status">{t("sound.copied")}</p>}
      {preview.notice === "offline" && <p role="alert" className="flex flex-wrap items-center gap-2">
        <span>{t("sound.vanillaOffline")}</span>
        {vanillaFailed && current && <button type="button" className="ghost" data-sound-copy={current}
          disabled={(draft?.volume ?? 1) === 0} onClick={() => void copyCommand(current)}>{t("sound.copyCommand")}</button>}
      </p>}
      {(preview.failed || (current && tab !== "vanilla" && !supportsOgg)) && <p role="alert" className="flex flex-wrap items-center gap-2">
        <span>{t("sound.unsupported")}</span>
        {vanillaFailed && current && preview.failed && <button type="button" className="ghost" data-sound-copy={current}
          disabled={(draft?.volume ?? 1) === 0} onClick={() => void copyCommand(current)}>{t("sound.copyCommand")}</button>}
      </p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </Modal>;
}
