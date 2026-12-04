// Slot 0 switches the active page; the remaining slots match layout.js.
export function chestSlots(layout, quests, stateForQuest, dependencyState) {
  const states = new Map();
  const slots = [{ text: "page:" + layout.token.split("/").at(-1) }];
  for (const action of layout.actions) {
    let text;
    if (action.kind === "quest") {
      const quest = quests.get(action.id);
      const state = stateForQuest(quest);
      states.set(action.id, state);
      text = `textures/tzgq/start_frame_${quest.shape ?? "normal"}_${state}`;
    }
    slots.push({ action, text });
  }
  for (const { from, to, texture } of layout.edges) {
    slots.push({ text: `textures/tzgq/${texture}_${dependencyState(states.get(from), states.get(to))}` });
  }
  return slots;
}
