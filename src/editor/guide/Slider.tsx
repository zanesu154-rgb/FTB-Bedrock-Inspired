import { useState } from "react";

/** Moving it is one step to undo. */
export function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const [moved, move] = useState<number>(), done = () => {
    if (moved !== undefined && moved !== value) onChange(moved);
    move(undefined);
  };
  return <label className="field">{label} {moved ?? value}<input type="range" min={min} max={max} value={moved ?? value} onChange={event => move(Number(event.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} /></label>;
}
