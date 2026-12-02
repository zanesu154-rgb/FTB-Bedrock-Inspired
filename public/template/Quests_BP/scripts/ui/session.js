import { system } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";

const sessions = new Map();
export const invalidate = id => sessions.delete(id);
export const tr = (translate, ...parameters) => parameters.length ? { translate, with: parameters } : { translate };
export const ui = (id, ...parameters) => tr("tzgq.ui." + id, ...parameters);
export const lines = entries => ({ rawtext: entries.flatMap((entry, index) => index ? [{ text: "\n" }, entry] : [entry]) });

export async function session(player, run) {
  const id = player.id;
  if (sessions.has(id)) return;
  const token = {};
  const deadline = system.currentTick + 20 * 180;
  sessions.set(id, token);
  const current = () => sessions.get(id) === token && player.isValid && system.currentTick < deadline;
  try {
    await run({
      current,
      async show(title, body, entries) {
        const form = new ActionFormData().title(title).body(body);
        for (const entry of entries) form.button(entry.label, entry.icon);
        for (let attempt = 0; attempt < 3 && current(); attempt++) {
          const response = await form.show(player);
          if (!current()) return;
          if (!response.canceled) return entries[response.selection]?.action;
          if (response.cancelationReason !== FormCancelationReason.UserBusy || attempt === 2) return;
          await system.waitTicks(10);
        }
      }
    });
  } catch (error) {
    console.warn(`[TZGQ] UI ${id}: ${error}`);
    if (current()) player.sendMessage(ui("error"));
  } finally {
    if (sessions.get(id) === token) invalidate(id);
  }
}
