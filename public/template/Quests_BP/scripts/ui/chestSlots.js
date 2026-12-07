// Slot 0 switches the active page; the remaining slots match layout.js.
export function chestSlots(layout, quests, stateForQuest, dependencyState, chapterStatus = () => ({}), requiredQuest = () => true, visibilityForQuest = () => "visible") {
  const states = new Map();
  const visibilities = new Map();
  const slots = [{ text: "page:" + layout.token.split("/").at(-1) }];
  const claimableChapters = new Set();
  for (const quest of quests.values()) {
    const state = stateForQuest(quest);
    const visibility = visibilityForQuest(quest);
    states.set(quest.id, state);
    visibilities.set(quest.id, visibility);
    if (state === "claimable" && visibility === "visible" && requiredQuest(quest)) claimableChapters.add(quest.chapterId);
  }
  for (const action of layout.actions) {
    let text;
    if (action.kind === "quest") {
      const quest = quests.get(action.id);
      const visibility = visibilities.get(action.id) ?? "visible";
      if (visibility === "hidden") {
        slots.push({ text: "textures/tzgq/start_concealed_hidden" });
        continue;
      }
      if (visibility === "secret") {
        slots.push({ text: `textures/tzgq/start_concealed_secret_${quest.shape ?? "normal"}` });
        continue;
      }
      const state = states.get(action.id);
      text = `textures/tzgq/start_frame_${quest.shape ?? "normal"}_${state}`;
    }
    if (action.kind === "chapter") {
      const status = chapterStatus(action.id);
      if (status.locked) {
        slots.push({ text: status.hidden ? "|chapter_hidden|" : "|chapter_locked|" });
        continue;
      }
      text = (claimableChapters.has(action.id) ? "|chapter_claimable|" : "") + (status.progress ?? "") || undefined;
    }
    slots.push({ action, text });
  }
  for (const { from, to, texture } of layout.edges) {
    if (visibilities.get(from) === "hidden" || visibilities.get(to) === "hidden") {
      slots.push({ text: "textures/tzgq/edge_hidden" });
      continue;
    }
    slots.push({ text: `textures/tzgq/${texture}_${dependencyState(states.get(from), states.get(to))}` });
  }
  return slots;
}
