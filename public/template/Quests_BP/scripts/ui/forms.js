import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { system } from "@minecraft/server";
import { ui } from "./session.js";

// Buttons are light and the text above them stands on a dark ground, so each has its own shades.
// No yellow of the game is dark enough for a light button; bold letters make up for it.
const COLORS = {
  button: { locked: "§c", claimable: "§v", complete: "§2", active: "§6§l" },
  body: { locked: "§c", claimable: "§6", complete: "§a", active: "§e" },
};
/** A text in the color of a quest state: red locked, orange ready to claim, green completed, yellow in progress. */
export const inStateColor = (state, text, place = "button") => [{ text: COLORS[place][state] }, text, { text: "§r" }];
export const stateText = (state, place) => inStateColor(state, ui("admin_state_" + state), place);

const wait = ticks => new Promise(resolve => system.runTimeout(resolve, ticks));

/** The chat window is still open right after a command, so the first tries can be refused. */
async function show(form, player) {
  for (let attempt = 0; attempt < 30 && player.isValid; attempt++) {
    const response = await form.show(player);
    if (response.cancelationReason !== "UserBusy") return response.canceled ? undefined : response;
    await wait(5);
  }
}

/** Shows one button per row. Returns the chosen row, "back", or undefined when closed. */
export async function pick(player, title, rows, label, { body, back, icon } = {}) {
  const form = new ActionFormData().title(title);
  if (body) form.body(body);
  for (const row of rows) {
    const texture = icon?.(row);
    if (texture) form.button(label(row), texture);
    else form.button(label(row));
  }
  if (back) form.button(back);
  const choice = (await show(form, player))?.selection;
  if (choice === undefined) return undefined;
  return choice < rows.length ? rows[choice] : "back";
}

/** One text field and some lists: [{ label, items, chosen }]. Returns [text, ...indexes], or undefined when closed. */
export async function ask(player, title, { field, placeholder, text, lists, submit }) {
  const form = new ModalFormData().title(title).textField(field, placeholder, { defaultValue: text });
  for (const { label, items, chosen } of lists) form.dropdown(label, items, { defaultValueIndex: chosen });
  form.submitButton(submit);
  return (await show(form, player))?.formValues;
}
