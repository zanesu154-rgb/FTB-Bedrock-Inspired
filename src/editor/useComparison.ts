import { useSiteNotice } from "../ui/useSiteNotice";
import { useEffect, useState } from "react";
import { db, type ScreenshotComparison } from "../store/db";

export function useComparison(projectId: string | null) {
  const [saved, setSaved] = useState<ScreenshotComparison>();
  const [error, setError] = useSiteNotice();
  const [image, setImage] = useState<{ blob: Blob; url: string }>();
  const settings = saved?.projectId === projectId ? saved : undefined;
  const screenshot = settings?.screenshot;

  useEffect(() => {
    let canceled = false;
    if (!projectId) return;
    setError(undefined);
    void db.comparisons.get(projectId).then(row => {
      if (!canceled) setSaved(row ?? {
        projectId, width: 1920, height: 1080, scale: 4, opacity: .5, difference: false, enabled: false,
      });
    }).catch(() => { if (!canceled) setError({ key: "error.useComparison.11" }); });
    return () => { canceled = true; };
  }, [projectId]);

  useEffect(() => {
    if (!screenshot) return;
    const url = URL.createObjectURL(screenshot);
    setImage({ blob: screenshot, url });
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);

  function update(patch: Partial<Omit<ScreenshotComparison, "projectId">>) {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSaved(next);
    void db.comparisons.put(next).catch(() => setError({ key: "error.useComparison.12" }));
  }

  return { settings, error, update, url: image && image.blob === screenshot ? image.url : undefined };
}
