import { skipStartupDialogs } from "./helpers/startup.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, resolveConfig } from "vite";

const { base } = await resolveConfig({}, "build");
const server = await preview({ base, preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ locale: "zh-CN", viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(6000);
  await skipStartupDialogs(page);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${base}`);
  const title = page.locator(".project-card");
  await title.waitFor();
  for (const historyOnly of [true, false]) {
    await page.evaluate(historyOnly => new Promise((resolve, reject) => {
      const open = indexedDB.open("tzgq");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["projects", "sessions"], "readwrite");
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => { db.close(); resolve(); };
        const projects = tx.objectStore("projects");
        const request = projects.getAll();
        request.onsuccess = () => {
          const [row] = request.result;
          const valid = { config: row.config, lang: row.lang };
          const draft = structuredClone(valid);
          draft.config.campaigns[0].quests[0].rewards = [{ id: "cmd", type: "command", command: "", textKey: "tzgq.cmd" }];
          if (!historyOnly) projects.put({ ...row, config: draft.config });
          tx.objectStore("sessions").put({ projectId: row.id, history: [draft, valid], historyIndex: historyOnly ? 1 : 0 });
        };
      };
    }), historyOnly);
    await page.reload();
    await title.waitFor();
    assert.equal(await page.getByText("本地项目读不出来").count(), 0);
    assert.equal(await page.getByRole("button", { name: "导出附加包" }).isDisabled(), !historyOnly);
    if (!historyOnly) {
      await page.locator(".prop-tabs button").filter({ hasText: "校验" }).click();
      await page.getByText(/命令奖励不能为空/).first().waitFor();
    }
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
