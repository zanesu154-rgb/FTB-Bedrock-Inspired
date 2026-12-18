import { uiText } from "./siteLanguage";
import { useEffect, useId, useRef, type FormEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ModalProps = {
  tour?: string;
  title: string;
  onClose: () => void;
  busy?: boolean;
  hideCancel?: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  footer: ReactNode;
};

export function Modal({ tour, title, onClose, busy = false, hideCancel, onSubmit, children, footer }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current!;
    const targets = [document.body, document.documentElement];
    const oldOverflow = targets.map((target) => target.style.overflow);
    element.showModal();
    targets.forEach((target) => { target.style.overflow = "hidden"; });
    return () => {
      element.close();
      targets.forEach((target, index) => { target.style.overflow = oldOverflow[index]; });
    };
  }, []);

  return createPortal(
    <dialog
      className="modal-root"
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form data-tour={tour} className="modal-panel" aria-busy={busy} onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSubmit(event);
      }}>
        <h2 className="modal-title" id={titleId}>{title}</h2>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">
          {!hideCancel && <button type="button" className="ghost" disabled={busy} onClick={onClose}>{uiText("ui.cancel")}</button>}
          {footer}
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
