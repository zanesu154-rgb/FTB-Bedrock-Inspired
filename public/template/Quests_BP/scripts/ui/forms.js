import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { system } from "@minecraft/server";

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

/** One text field and one list. Returns [text, index], or undefined when closed. */
export async function ask(player, title, { field, placeholder, text, list, items, chosen, submit }) {
  const form = new ModalFormData().title(title)
    .textField(field, placeholder, { defaultValue: text })
    .dropdown(list, items, { defaultValueIndex: chosen })
    .submitButton(submit);
  return (await show(form, player))?.formValues;
}
