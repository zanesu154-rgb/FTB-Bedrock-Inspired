import assert from "node:assert/strict";

export async function checkIconCells(page, icons) {
  await icons.first().waitFor({state:"attached"});
  for (const colorScheme of ["dark","light"]) {
    await page.emulateMedia({colorScheme});
    await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, colorScheme);
    const errors = await icons.evaluateAll(elements => elements.flatMap(el => {
      const layers = [el, ...el.querySelectorAll("img")];
      return layers.filter(layer => [null,"::before","::after"].some(pseudo => {
        const s = getComputedStyle(layer, pseudo);
        return (!pseudo || s.content !== "none") &&
          (s.backgroundImage !== "none" || s.backgroundColor !== "rgba(0, 0, 0, 0)");
      })).map(layer => layer.outerHTML.slice(0,100));
    }));
    assert.deepEqual(errors, [], colorScheme + " icon backgrounds: " + errors.join(", "));
  }
}
