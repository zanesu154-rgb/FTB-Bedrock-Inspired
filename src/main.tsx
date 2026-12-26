import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { listenForUpdate } from "./ui/loadModule";
import { useEditor } from "./store/editorStore";
import { uiText } from "./i18n/messages";
import { demoFrame } from "./editor/tour/demo";
import { startAccounts } from "./account/state";
import { MOVE_FROM, MOVE_TO } from "./site/move/config";
import { beforeEditor } from "./site/move/start";

// iPhones and iPads zoom into any field with small text and stay there. This stops only that:
// they still let people pinch, while other browsers would not, so it is for them alone.
if (!demoFrame && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))) {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content += ", maximum-scale=1";
}

listenForUpdate(() => {
  const banner = document.createElement("div");
  banner.className = "site-update";
  banner.setAttribute("role", "alert");
  const button = document.createElement("button");
  button.className = "primary";
  button.textContent = uiText("ui.refreshNow");
  button.onclick = () => {
    button.disabled = true;
    const refresh = () => {
      const state = useEditor.getState();
      const save = state.saveStates[state.projectId ?? ""];
      if (save === "saving") return;
      unsubscribe();
      if (save === "failed") {
        banner.firstChild!.textContent = uiText("ui.saveFailed");
        button.disabled = false;
      } else location.reload();
    };
    const unsubscribe = useEditor.subscribe(refresh);
    refresh();
  };
  banner.append(uiText("ui.siteUpdated"), button);
  document.body.append(banner);
});

void document.fonts?.ready.then(() => {
  document.documentElement.dataset.fonts = "ready";
});

if (!demoFrame) startAccounts();

const root = createRoot(document.getElementById("root")!);
const open = () => root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (!demoFrame && (MOVE_TO || MOVE_FROM)) void beforeEditor(root).then(ready => { if (ready) open(); }, open);
else open();
