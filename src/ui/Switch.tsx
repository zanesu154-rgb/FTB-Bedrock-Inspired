import type { ReactNode } from "react";

export function Switch({ checked, onChange, children, icon, disabled }: {
  checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; icon?: ReactNode; disabled?: boolean;
}) {
  return <label className="switch-row">
    <input type="checkbox" role="switch" checked={checked} disabled={disabled}
      onChange={event => onChange(event.target.checked)} />
    {icon}
    <span>{children}</span>
  </label>;
}
