import { CONFIG_ID_MAX, DP_KEY_MAX } from "./limits";

export const teamPropertyKey = (campaignId: string, questId: string) =>
  `tzgq:v1:team:${campaignId}:team_999999:${questId}`;
export const soloPropertyKey = (campaignId: string, questId: string) =>
  `tzgq:v1:solo:${campaignId}:${questId}`;

export function questKeyBudget(mode: "solo" | "team") {
  const key = mode === "team" ? teamPropertyKey : soloPropertyKey;
  return DP_KEY_MAX - key("", "").length;
}

export function questIdLimit(campaign: { id: string; progressMode: "solo" | "team" }) {
  return Math.min(CONFIG_ID_MAX, Math.max(0, questKeyBudget(campaign.progressMode) - campaign.id.length));
}
