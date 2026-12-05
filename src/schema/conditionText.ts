export function conditionTextKey(campaignId: string, questId: string, conditionId: string) {
  return `tzgq.campaign.${campaignId}.quest.${questId}.cond.${conditionId}`;
}

export function isConditionTextKey(key: string) {
  return /^tzgq\.campaign\.[a-z0-9_]+\.quest\.[a-z0-9_]+\.cond\.[a-z0-9_]+$/.test(key);
}
