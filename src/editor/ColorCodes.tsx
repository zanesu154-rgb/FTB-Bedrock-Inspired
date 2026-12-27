import { useState } from "react";
import { uiText } from "../ui/siteLanguage";
import { Modal } from "../ui/Modal";
import { CODE_COLORS } from "./mcText";

const FORMATS = [["l", "ui.codes.bold"], ["o", "ui.codes.italic"], ["k", "ui.codes.scrambled"], ["r", "ui.codes.reset"]] as const;

/** The game's § codes, one press to copy each (docs/spec/book-colors.md §5.1). */
export function ColorCodes({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState<{ code: string; ok: boolean }>();
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied({ code, ok: true });
    } catch { setCopied({ code, ok: false }); }
  };
  const mark = (code: string) => copied?.ok && copied.code === code ? "" : undefined;
  return <Modal title={uiText("ui.codes.title")} onClose={onClose} onSubmit={onClose} hideCancel
    footer={<button className="modal-action">{uiText("ui.close")}</button>}>
    <p className="color-codes-help">{uiText("ui.codes.help")}</p>
    <div className="color-codes">
      {Object.entries(CODE_COLORS).map(([letter, color]) => {
        const code = `\u00a7${letter}`;
        return <button key={letter} type="button" data-code={letter} data-copied={mark(code)} title={color.toUpperCase()}
          aria-label={`${uiText("ui.copy")} ${code}`} onClick={() => void copy(code)}><i style={{ background: color }} />{code}</button>;
      })}
    </div>
    <div className="color-codes color-code-formats">
      {FORMATS.map(([letter, label]) => {
        const code = `\u00a7${letter}`;
        return <button key={letter} type="button" data-code={letter} data-copied={mark(code)} onClick={() => void copy(code)}><b>{code}</b> {uiText(label)}</button>;
      })}
    </div>
    <p className="color-codes-status" role="status">{copied ? uiText(copied.ok ? "ui.codes.copied" : "ui.codes.failed").replace("{code}", copied.code) : "\u00a0"}</p>
  </Modal>;
}
