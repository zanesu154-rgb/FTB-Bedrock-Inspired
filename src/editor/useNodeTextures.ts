import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// WebKit can decode nested SVG images but fail to composite them inside a transformed
// foreignObject. Keep the live SVG artwork there, including Chrome on iOS.
export function nativeGraphArtwork() {
  return typeof navigator !== "undefined" && /AppleWebKit/.test(navigator.userAgent)
    && !/Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
}

export function useNodeTextures(nodes: ReactNode) {
  const ref = useRef<SVGForeignObjectElement>(null);
  const [loaded, setLoaded] = useState<{ nodes: ReactNode; ids: Set<string> }>();
  useLayoutEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    let active = true;
    const ready = new Set<string>();
    const actions = layer.querySelectorAll<HTMLElement>("[data-ui-control^='action_']");
    const checks = Array.from(actions, async action => {
      const id = action.querySelector<HTMLElement>("[data-preview-quest]")?.dataset.previewQuest;
      if (!id) return;
      const parts = ["frame", "icon"].map(part =>
        action.querySelectorAll<SVGImageElement | HTMLImageElement>(`:scope > [data-ui-control="${part}"] :is(image,img)`));
      if (parts.some(images => !images.length)) return;
      await Promise.all(parts.flatMap(images => Array.from(images, image => {
        if ("decode" in image && typeof image.decode === "function") return image.decode();
        const probe = new Image();
        probe.src = image.getAttribute("href") ?? "";
        return probe.decode();
      })));
      ready.add(id);
    });
    // A broken texture only leaves that node on its native SVG fallback.
    void Promise.allSettled(checks).then(() => {
      if (active) setLoaded({ nodes, ids: ready });
    });
    return () => { active = false; };
  }, [nodes]);
  return { ref, ready: loaded && loaded.nodes === nodes ? loaded.ids : undefined };
}
