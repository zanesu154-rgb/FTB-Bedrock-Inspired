import assert from "node:assert/strict";
// Start before React handles navigation. Measure the actual aperture on every
// animation frame, including frames where the target is absent or remounted.
export async function watchTransitions(page) {
  await page.evaluate(() => {
    const stats = (window.tourFrames = { errors: [], moves: 0, frames: 0, waiting: 0 });
    window.demoSteps = new Set();
    window.checkViewport = () => {
      const dialog = document.querySelector(".tour-dialog");
      const iframe = dialog.querySelector("iframe");
      const doc = iframe.contentDocument;
      const port = doc.querySelector(".package-viewport");
      if (!port) return "missing preview viewport";
      const roots = [
        port,
        doc.querySelector(".topbar"),
        doc.querySelector('[data-tour="properties"]'),
        doc.querySelector(".package-preview"),
      ];
      if (roots.some((r) => !r)) return "missing editor root";
      if (!iframe.dataset.mountId) {
        iframe.dataset.mountId = crypto.randomUUID();
        for (const root of roots) root.dataset.mountId = iframe.dataset.mountId;
      }
      for (const root of roots)
        if (root.dataset.mountId !== iframe.dataset.mountId) return "remounted " + root.className;
      const step = dialog.querySelector(".tour-bubble").dataset.step;
      // Import and skin demos change preview inputs twice (demo and restore).
      // Going back to File or Mode must reuse the restored artifact.
      if (["main", "skin"].includes(step) && dialog.querySelector(".tour-bubble").dataset.stage === "practice")
        iframe.dataset.initialGenerations = doc.body.dataset.generations;
      if (
        ["player", "file", "page", "mode"].includes(step) &&
        doc.body.dataset.generations &&
        !iframe.dataset.initialGenerations
      )
        iframe.dataset.initialGenerations = doc.body.dataset.generations;
      if (
        [
          "player",
          "page",
          "select",
          "file",
          "mode",
          "detail",
          "site-language",
          "preview-language",
          "validation",
          "export",
          "install",
        ].includes(step) &&
        iframe.dataset.initialGenerations !== doc.body.dataset.generations
      ) {
        return "preview regenerated without data change";
      }

      for (const node of port.querySelectorAll("[data-quest], [data-ui-control]")) {
        if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const { width, height } = node.getBoundingClientRect();
        if (width && height) return null;
      }
      return "empty canvas or preview";
    };
    let last, previous;
    function sample() {
      const dialog = document.querySelector(".tour-dialog[data-running=true]");
      const hole = dialog?.querySelector(".tour-hole");
      const bubble = dialog?.querySelector(".tour-bubble");
      if (bubble?.dataset.stage === "demo") window.demoSteps.add(bubble.dataset.step);
      if (hole && (!hole.hidden || hole === last)) {
        stats.frames++;
        const style = getComputedStyle(hole);
        const { x, y, width, height } = hole.getBoundingClientRect();
        const rect = [x, y, width, height].join();
        if (
          !width ||
          !height ||
          hole.hidden ||
          style.visibility !== "visible" ||
          +style.opacity === 0 ||
          style.boxShadow === "none"
        )
          stats.errors.push("missing aperture");
        if (hole.getAnimations().length) stats.moves++;
        if (bubble.dataset.stage === "loading" && previous && last === hole && !hole.getAnimations().length) {
          stats.waiting++;
          if (rect !== previous && hole.dataset.moving !== "true") stats.errors.push("moved before handoff");
        }
        // A newly created empty book legitimately has no quest nodes.
        const error = window.checkViewport();
        if (
          error &&
          !(
            error === "empty canvas or preview" &&
            ["create", "rename", "backup", "restore"].includes(bubble.dataset.step)
          )
        )
          stats.errors.push(error + " / " + bubble.dataset.step);
        previous = rect;
        last = hole;
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
}
export async function verifyFrames(page, reduced) {
  const stats = await page.evaluate(() => window.tourFrames);
  console.log("Tour frames", stats);
  assert.deepEqual(stats.errors, []);
  assert.ok(stats.frames > 0 && stats.waiting > 0);
  assert.equal(stats.moves > 0, !reduced);
}

export async function checkLanguage(page, locale) {
  const demo = page.frameLocator(".tour-dialog iframe");

  const lang = locale.replace("_", "-");
  assert.equal(await demo.locator('[data-tour="site-language"] [aria-pressed=true]').getAttribute("lang"), lang);
  assert.equal(await demo.locator('[data-tour="preview-language"]').inputValue(), locale);
  assert.equal(await page.locator(".tour-bubble").getAttribute("lang"), lang);
}
