import type { ReactNode } from "react";

export function Switch({ checked, onChange, children, disabled }: {
  checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; disabled?: boolean;
}) {
  return <label className="switch-row">
    <input type="checkbox" role="switch" checked={checked} disabled={disabled}
      onChange={event => onChange(event.target.checked)} />
    <span>{children}</span>
  </label>;
}
