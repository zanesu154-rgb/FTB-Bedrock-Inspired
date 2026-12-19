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
    function compare(target, box, frame, label) {
      if (!target?.isConnected || !target.checkVisibility({ visibilityProperty: true }) || box.hidden) {
        stats.errors.push("invisible " + label);
        return;
      }
      const r = target.getBoundingClientRect(),
        f = frame.getBoundingClientRect();
      const xScale = f.width / frame.offsetWidth,
        yScale = f.height / frame.offsetHeight;
      const b = box.getBoundingClientRect();
      let x = Math.max(0, r.left),
        y = Math.max(0, r.top),
        right = Math.min(r.right, frame.clientWidth),
        bottom = Math.min(r.bottom, frame.clientHeight);
      for (
        let ancestor = target.parentElement;
        ancestor && !ancestor.matches(":modal");
        ancestor = ancestor.parentElement
      ) {
        const css = frame.contentWindow.getComputedStyle(ancestor);
        const a = ancestor.getBoundingClientRect();
        if (css.overflowX !== "visible") {
          x = Math.max(x, a.x + (ancestor.clientLeft * a.width) / (ancestor.offsetWidth || 1));
          right = Math.min(
            right,
            a.right -
              ((ancestor.offsetWidth - ancestor.clientWidth - ancestor.clientLeft) * a.width) /
                (ancestor.offsetWidth || 1),
          );
        }
        if (css.overflowY !== "visible") {
          y = Math.max(y, a.y + (ancestor.clientTop * a.height) / (ancestor.offsetHeight || 1));
          bottom = Math.min(
            bottom,
            a.bottom -
              ((ancestor.offsetHeight - ancestor.clientHeight - ancestor.clientTop) * a.height) /
                (ancestor.offsetHeight || 1),
          );
        }
      }
      const delta = Math.max(
        Math.abs(b.x - (f.x + x * xScale)),
        Math.abs(b.y - (f.y + y * yScale)),
        Math.abs(b.right - (f.x + right * xScale)),
        Math.abs(b.bottom - (f.y + bottom * yScale)),
      );
      if (delta > 2 || !b.width || !b.height)
        stats.errors.push(
          label +
            " alignment " +
            Math.round(delta) +
            " hole " +
            [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)].join(",") +
            " target " +
            [
              Math.round(f.x + x * xScale),
              Math.round(f.y + y * yScale),
              Math.round((right - x) * xScale),
              Math.round((bottom - y) * yScale),
            ].join(","),
        );
      const mask = getComputedStyle(document.querySelector(".tour-shade"));
      const bubble = document.querySelector(".tour-bubble");
      if (
        ["detail-stone", "detail-diamond", "detail-options"].includes(target.dataset.tour) &&
        target.getAttribute("aria-expanded") === "true"
      ) {
        const pop = target.ownerDocument.querySelector(".detail-popover").getBoundingClientRect();
        const dx = Math.max(0, r.left - pop.right, pop.left - r.right);
        const dy = Math.max(0, r.top - pop.bottom, pop.top - r.bottom);
        if (Math.hypot(dx, dy) > 16 || (dx === 0 && dy === 0))
          stats.errors.push("entry obscured or too far " + label);
        const tip = bubble.getBoundingClientRect();
        if (
          tip.left < f.left + pop.right * xScale &&
          tip.right > f.left + pop.left * xScale &&
          tip.top < f.top + pop.bottom * yScale &&
          tip.bottom > f.top + pop.top * yScale
        )
          stats.errors.push("bubble overlaps entry popover " + label);
        stats.popovers = (stats.popovers || 0) + 1;
      }
      const modal = target.closest("dialog[open]");
      let opening = b;
      if (modal) {
        const panel = modal.querySelector(".modal-panel").getBoundingClientRect();
        opening = new DOMRect(
          f.x + panel.x * xScale,
          f.y + panel.y * yScale,
          panel.width * xScale,
          panel.height * yScale,
        );
        // A viewport-sized shade with just one non-repeating panel cutout.
        const shade = document.querySelector(".tour-shade").getBoundingClientRect();
        if (
          shade.width !== innerWidth ||
          shade.height !== innerHeight ||
          mask.backgroundColor === "rgba(0, 0, 0, 0)" ||
          mask.visibility !== "visible" ||
          mask.maskPosition.split(",").length !== 2 ||
          !mask.maskRepeat.endsWith("no-repeat")
        )
          stats.errors.push("missing outside shade " + label);
        const backdrop = frame.contentWindow.getComputedStyle(modal, "::backdrop");
        if (+mask.opacity !== 1 || backdrop.backgroundColor !== "rgba(0, 0, 0, 0)")
          stats.errors.push("dimmed dialog " + label);
      } else if (+mask.opacity !== 1) stats.errors.push("missing dim " + label);
      if (["collect", "reward", "choice", "random", "rarity", "icon", "visibility"].includes(bubble.dataset.step)) {
        const panel = bubble.getBoundingClientRect();
        if (panel.left < b.right && panel.right > b.left && panel.top < b.bottom && panel.bottom > b.top)
          stats.errors.push("bubble overlaps " + label);
        if (!label.startsWith("result ") && (Math.abs(b.height - r.height) > 2 || Math.abs(b.width - r.width) > 2))
          stats.errors.push("clipped " + label);
        const scroll = target.parentElement?.closest(".quest-sections,.prop,.modal-body,.resource-options");
        if (scroll && scroll.clientHeight >= r.height + 96) {
          const sr = scroll.getBoundingClientRect();
          const gap = Math.min(r.top - sr.top, sr.bottom - r.bottom);
          if (gap < 47) stats.errors.push("margin " + label + " " + gap);
        }
      }
      const i = modal || box.matches(".tour-hole") ? 1 : 2;
      const pair = (s) => s.split(",")[i]?.trim().split(" ").map(parseFloat) ?? [];
      const [mx, my] = pair(mask.maskPosition),
        [mw, mh] = pair(mask.maskSize);
      if (
        !mask.maskComposite.startsWith("subtract") ||
        !(
          Math.max(
            Math.abs(mx - opening.left),
            Math.abs(my - opening.top),
            Math.abs(mw - opening.width),
            Math.abs(mh - opening.height),
          ) <= 2
        )
      )
        stats.errors.push("dimmed " + label);
    }
    window.checkPractice = (id, value) => {
      const frame = document.querySelector(".tour-dialog iframe");
      const target = frame.contentWindow.tourWorkshop.resolve({ target: id, value });
      compare(target, document.querySelector(".tour-hole"), frame, "practice " + id);
    };
    let last, previous;
    function sample() {
      const dialog = document.querySelector(".tour-dialog[data-running=true]");
      const hole = dialog?.querySelector(".tour-hole");
      const bubble = dialog?.querySelector(".tour-bubble");
      if (bubble?.dataset.stage === "demo") window.demoSteps.add(bubble.dataset.step);
      const frame = dialog?.querySelector("iframe");
      const api = frame?.contentWindow?.tourWorkshop;
      if (api && !api.instrumented) {
        api.instrumented = true;
        const perform = api.perform;
        api.perform = (action, el, value) => {
          if (bubble.dataset.stage === "demo") {
            const scope = action.scope ? api.find(action.scope) : el;
            compare(scope, hole, frame, action.target);
            const r = hole.getBoundingClientRect();
            if (
              hole.getAnimations().length ||
              +getComputedStyle(bubble).opacity !== 1 ||
              [r.x, r.y, r.width, r.height].join() !== previous
            )
              stats.errors.push("early " + action.target);
            stats.actions = (stats.actions || 0) + 1;
          }
          return perform(action, el, value);
        };
      }
      if (bubble?.dataset.stage === "done" && !bubble.dataset.checked) {
        const id = bubble.dataset.step;
        const before = stats.errors.length;
        const boxes = [hole, dialog.querySelector(".tour-result")].filter((b) => !b.hidden);
        const paired = [
          "page",
          "select",
          "restore",
          "item",
          "block",
          "add",
          "icon",
          "visibility",
          "site-language",
          "preview-language",
          "mode",
          "skin",
          "theme",
          "background",
        ];
        if (id !== "backup" && boxes.length !== (paired.includes(id) ? 2 : 1))
          stats.errors.push("missing result " + id);
        if (id === "backup" && boxes.length) stats.errors.push("stale backup");
        for (const b of boxes)
          compare(api.find(b.dataset.region), b, frame, "result " + id + " " + b.dataset.region);
        const tries = Number(bubble.dataset.retries || 0) + 1;
        bubble.dataset.retries = String(tries);
        // The sampler runs before the highlight's own frame callback. A result
        // that is still moving on the first done frame is checked again.
        if (stats.errors.length === before || tries >= 8) {
          bubble.dataset.checked = "true";
          stats.results = (stats.results || 0) + 1;
        } else stats.errors.length = before;
      } else if (bubble && bubble.dataset.stage !== "done") delete bubble.dataset.checked;
      if (hole?.hidden && hole === last && bubble.dataset.step !== "backup" && bubble.dataset.stage === "done")
        stats.errors.push("empty final aperture " + bubble.dataset.step);
      if (hole && (!hole.hidden || hole === last)) {
        stats.frames++;
        const style = getComputedStyle(hole);
        const { x, y, width, height } = hole.getBoundingClientRect();
        const rect = [x, y, width, height].join();
        if (
          !hole.hidden &&
          (!width ||
            !height ||
            style.visibility !== "visible" ||
            +style.opacity === 0 ||
            style.boxShadow === "none")
        )
          stats.errors.push("missing aperture " + bubble.dataset.step);
        if (hole.getAnimations().some((a) => ["top", "left", "width", "height"].includes(a.transitionProperty)))
          stats.moves++;
        if (bubble.dataset.stage === "loading" && previous && last === hole && !hole.getAnimations().length) {
          stats.waiting++;
          if (!hole.hidden && rect !== previous && hole.dataset.moving !== "true")
            stats.errors.push("moved before handoff");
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
  if (reduced) assert.ok(stats.actions >= 60);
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
