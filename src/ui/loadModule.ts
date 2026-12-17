const notice = "btb:site-updated";

export function reportModuleFailure(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  if (!/failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css for|loading chunk .* failed/i.test(text)) return false;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(notice));
  return true;
}

export async function loadModule<T>(request: Promise<T>) {
  try {
    return await request;
  } catch (error) {
    if (reportModuleFailure(error)) throw new Error("ui.siteUpdated");
    throw error;
  }
}

export function listenForUpdate(show: () => void) {
  const handle = () => {
    try {
      if (sessionStorage.getItem(notice)) return;
      sessionStorage.setItem(notice, "1");
    } catch { /* Storage may be disabled. */ }
    show();
  };
  window.addEventListener(notice, handle, { once: true });
  // Do not preventDefault: Vite must reject the import rather than resolve undefined.
  window.addEventListener("vite:preloadError", event => reportModuleFailure((event as Event & { payload: unknown }).payload));
}
