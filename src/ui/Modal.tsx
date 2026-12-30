import { uiText } from "./siteLanguage";
import { useEffect, useId, useRef, type FormEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ModalProps = {
  tour?: string;
  title: string;
  onClose: () => void;
  busy?: boolean;
  hideCancel?: boolean;
  externalChallenge?: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  footer: ReactNode;
};

export function Modal({ tour, title, onClose, busy = false, hideCancel, externalChallenge, onSubmit, children, footer }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current!;
    const targets = [document.body, document.documentElement];
    const oldOverflow = targets.map((target) => target.style.overflow);
    // hCaptcha mounts its challenge under body. A native modal makes that iframe inert.
    const editor = document.getElementById("root");
    const wasInert = editor?.inert;
    if (externalChallenge) {
      if (editor) editor.inert = true;
      element.show();
    } else {
      element.showModal();
      // The browser focuses the first control. A link in the text would look selected, so the window itself takes the focus.
      if (document.activeElement?.tagName === "A") element.focus();
    }
    targets.forEach((target) => { target.style.overflow = "hidden"; });
    return () => {
      element.close();
      if (externalChallenge && editor) editor.inert = !!wasInert;
      targets.forEach((target, index) => { target.style.overflow = oldOverflow[index]; });
    };
  }, [externalChallenge]);

  return createPortal(
    <dialog
      className="modal-root"
      data-external-challenge={externalChallenge || undefined}
      onKeyDown={event => {
        if (externalChallenge && event.key === "Escape" && !busy) onClose();
      }}
      ref={dialog}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Leaving the file window without a file is a cancel event too, and it comes up to here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form data-tour={tour} className="modal-panel" aria-busy={busy} onSubmit={(event) => {
        event.preventDefault();
        // React also hands over what a window opened inside this one submits.
        if (!busy && event.target === event.currentTarget) onSubmit(event);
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
