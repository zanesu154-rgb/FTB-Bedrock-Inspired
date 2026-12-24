import { uiText } from "../i18n/messages";
import type { QuestConfig } from "../schema/quest";
import type { Issue } from "../schema/validate";
import { UNLOCK_WARNING } from "../export/contract";

export type ProgressMode = "solo" | "team";

export type ExportIdentity = {
  name: string;
  version: [number, number, number];
  bpHeader: string;
  bpData: string;
  bpScript: string;
  rpHeader: string;
  rpModule: string;
  /** Which target the saved resource-pack UUIDs were exported for. */
  rpTarget?: "full" | "desktop" | "phone" | "custom";
  /** Hash of the last export, ignoring files that exist only for the target device. */
  contentHash?: string;
};

export type ModeState = {
  config: QuestConfig;
  progressModeLocked: boolean;
  lockedModes: Record<string, ProgressMode>;
  identity: ExportIdentity | null;
};

export function newIdentity(name = "BTB Quests"): ExportIdentity {
  return {
    name,
    version: [1, 0, 0],
    bpHeader: crypto.randomUUID(),
    bpData: crypto.randomUUID(),
    bpScript: crypto.randomUUID(),
    rpHeader: crypto.randomUUID(),
    rpModule: crypto.randomUUID(),
  };
}

export function trySetProgressMode(state: ModeState, campaignId: string, mode: ProgressMode): { state: ModeState; issue?: Issue } {
  if (state.progressModeLocked) {
    return {
      state,
      issue: {
        severity: "error",
        code: "mode.frozen",
        message: uiText("error.progressMode.122"),
        loc: { campaignId },
      },
    };
  }
  return {
    state: {
      ...state,
      config: {
        ...state.config,
        campaigns: state.config.campaigns.map((campaign) => campaign.id === campaignId ? { ...campaign, progressMode: mode } : campaign),
      },
    },
  };
}

export function duplicateProject<T extends ModeState>(state: T): T {
  return {
    ...structuredClone(state),
    identity: newIdentity(state.identity?.name ?? "BTB Quests"),
    progressModeLocked: false,
    lockedModes: {},
  };
}

export function unlockProject<T extends ModeState>(state: T): T {
  return { ...state, progressModeLocked: false };
}

export function lockAfterExport<T extends ModeState>(state: T): T {
  const lockedModes: Record<string, ProgressMode> = {};
  for (const campaign of state.config.campaigns) lockedModes[campaign.id] = campaign.progressMode;
  return { ...state, progressModeLocked: true, lockedModes };
}

export { UNLOCK_WARNING };
