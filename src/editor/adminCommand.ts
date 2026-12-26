import { uiText } from "../i18n/messages";
import type { MenuItem } from "./ContextMenu";

export const adminStates = ["locked", "unlocked", "claimable", "completed", "reset"] as const;

/** The game command for one quest or chapter. docs/spec/admin-commands.md */
export const adminCommand = (kind: "quest" | "chapter", state: (typeof adminStates)[number], id: string, campaign: string) =>
  `/tzgq:set_${kind} ${state} ${id} @s ${campaign}`;

export function adminCommandMenu(kind: "quest" | "chapter", id: string, campaign: string): MenuItem {
  // The canvas shows short notices for the whole editor.
  const done = (key: string) => window.dispatchEvent(new CustomEvent("tzgq:notice", { detail: key }));
  return {
    label: uiText("ui.adminCommand"),
    children: adminStates.map(state => ({
      label: uiText("tzgq.ui.admin_" + state),
      run: () => void navigator.clipboard.writeText(adminCommand(kind, state, id, campaign))
        .then(() => done("ui.adminCommandCopied"), () => done("ui.couldNotAccessTheSystemClipboard")),
    })),
  };
}
