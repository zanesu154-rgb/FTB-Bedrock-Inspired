import { useEditor } from "../store/editorStore";

/**
 * A new quest's ID follows its title and first goal, so the ID can change while the quest is being edited.
 * Whatever is open for that quest has to stay open: these functions tell a renamed quest from a different one.
 */
const next = new Map<string, string>();
const former = new Map<string, string[]>();
const keys = new Map<string, string>();
let count = 0;

/** The one quest whose ID differs between two versions of a list, if everything else is in place. */
export function renamedQuestId(before: readonly { id: string }[], after: readonly { id: string }[]) {
  if (before.length !== after.length) return;
  const changed = before.flatMap((quest, index) => quest.id === after[index].id ? [] : [{ from: quest.id, to: after[index].id }]);
  const [rename] = changed;
  if (changed.length === 1 && !after.some(quest => quest.id === rename.from) && !before.some(quest => quest.id === rename.to)) return rename;
}

const list = (state = useEditor.getState()) => state.config.campaigns.find(entry => entry.id === state.campaignId)?.quests;

// Runs before React renders the change, because it subscribes when the module loads.
useEditor.subscribe((state, previous) => {
  if (state.projectId !== previous.projectId || state.campaignId !== previous.campaignId) {
    next.clear(); former.clear(); keys.clear();
    return;
  }
  if (state.config === previous.config) return;
  const before = list(previous), after = list(state);
  const rename = before && after && before !== after && renamedQuestId(before, after);
  if (!rename) return;
  const { from, to } = rename;
  next.set(from, to);
  former.set(to, [from, ...former.get(from) ?? []]);
  keys.set(to, questKey(from));
  // A later quest that takes the free ID is a different one.
  keys.set(from, `${from}#${++count}`);
});

/** The current ID of a quest that was opened under an earlier one. */
export function currentQuestId(id: string) {
  const quests = list();
  const seen = new Set<string>();
  let current = id;
  while (!quests?.some(quest => quest.id === current)) {
    const to = next.get(current);
    if (!to || seen.has(to)) return id;
    seen.add(current = to);
  }
  return current;
}

/** Earlier IDs, newest first. The generated preview still uses one until it is rebuilt. */
export const formerIds = (id: string): readonly string[] => former.get(id) ?? [];

/** Stays the same when the quest is renamed; for React keys. */
export function questKey(id: string) {
  return keys.get(id) ?? id;
}
