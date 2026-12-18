import { MiddleSelect } from "../../ui/MiddleSelect";
import { useEffect, useState } from "react";
import { publicUrl } from "../../publicUrl";
import { MAX_COOLDOWN_SEC } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";

const COOLDOWN_UNITS = [
  { id: "s", label: "ui.sec", factor: 1 },
  { id: "m", label: "ui.min", factor: 60 },
  { id: "h", label: "ui.hr", factor: 3600 },
  { id: "d", label: "ui.day", factor: 86400 },
] as const;

function pickCooldownUnit(seconds: number) {
  if (seconds % 86400 === 0) return COOLDOWN_UNITS[3];
  if (seconds % 3600 === 0) return COOLDOWN_UNITS[2];
  if (seconds % 60 === 0) return COOLDOWN_UNITS[1];
  return COOLDOWN_UNITS[0];
}

export function CooldownField({ cooldownSec, onChange }: { cooldownSec: number; onChange: (seconds: number) => void }) {
  const [unitId, setUnitId] = useState<(typeof COOLDOWN_UNITS)[number]["id"]>(() => pickCooldownUnit(cooldownSec).id);
  const unit = COOLDOWN_UNITS.find(entry => entry.id === unitId) ?? COOLDOWN_UNITS[0];
  const [draft, setDraft] = useState(() => String(Math.max(1, Math.round(cooldownSec / unit.factor))));
  useEffect(() => {
    setDraft(String(Math.max(1, Math.round(cooldownSec / unit.factor))));
  }, [cooldownSec, unit.factor]);
  const commit = (raw: string, nextFactor: number) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setDraft(String(Math.max(1, Math.round(cooldownSec / nextFactor))));
      return;
    }
    const seconds = Math.min(MAX_COOLDOWN_SEC, Math.max(1, Math.round(parsed * nextFactor)));
    onChange(seconds);
    setDraft(String(Math.max(1, Math.round(seconds / nextFactor))));
  };
  return (
    <label className="field"><span><img className="inline-block h-3.5 w-3.5 align-text-bottom mr-1" style={{ imageRendering: "pixelated" }} src={publicUrl("skin/vanilla/time.png")} alt="" />{uiText("ui.cooldown")}</span>
      <div className="flex gap-1">
        <input type="number" min={1} max={Math.floor(MAX_COOLDOWN_SEC / unit.factor)} step={1}
          aria-label={uiText("ui.cooldown")} value={draft}
          onChange={event => setDraft(event.target.value)}
          onBlur={event => commit(event.target.value, unit.factor)}
          onKeyDown={event => { if (event.key === "Enter") commit(event.currentTarget.value, unit.factor); }} />
        <MiddleSelect aria-label={uiText("ui.cooldown")} value={unitId} onChange={event => {
          const next = COOLDOWN_UNITS.find(entry => entry.id === event.target.value) ?? COOLDOWN_UNITS[0];
          setUnitId(next.id);
          commit(draft, next.factor);
        }}>
          {COOLDOWN_UNITS.map(entry => <option key={entry.id} value={entry.id}>{uiText(entry.label)}</option>)}
        </MiddleSelect>
      </div>
    </label>
  );
}
