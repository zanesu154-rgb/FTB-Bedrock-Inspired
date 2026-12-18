import { createRequire } from "node:module";

const { version } = createRequire(import.meta.url)("../../../package.json");

export function skipStartupDialogs(page) {
  return page.addInitScript(current => {
    localStorage.setItem("btb.tour.v1.seen", "1");
    localStorage.setItem("tzgq.seenVersion", current);
  }, version);
}
