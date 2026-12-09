// Slot 0 switches the active page; the remaining slots match layout.js.
export function chestSlots(layout, quests, stateForQuest, dependencyState, chapterStatus = () => ({}), requiredQuest = () => true, visibilityForQuest = () => "visible", isComplete, isCooldown = () => false, isReady = () => false) {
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
      // _ready: the items to submit are in the inventory; the frame stays active, a badge shows.
      const suffix = state === "complete" && isCooldown(quest) ? "_cooldown" : state === "active" && isReady(quest) ? "_ready" : "";
      text = `textures/tzgq/start_frame_${quest.shape ?? "normal"}_${state}${suffix}`;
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
  const completed = isComplete ?? (id => states.get(id) === "complete" || states.get(id) === "claimable");
  for (const { from, to, texture } of layout.edges) {
    if (visibilities.get(from) === "hidden" || visibilities.get(to) === "hidden") {
      slots.push({ text: "textures/tzgq/edge_hidden" });
      continue;
    }
    const edgeState = dependencyState(completed(from) ? "complete" : states.get(from), completed(to) ? "complete" : states.get(to));
    slots.push({ text: `textures/tzgq/${texture}_${edgeState}` });
  }
  return slots;
}
