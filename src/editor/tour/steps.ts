import { ACCOUNTS } from "../../account/api";

export type Chapter = { title: string; steps: readonly { id: string; mode: "dim" | "ring"; text: string }[] };

export const chapters: readonly Chapter[] = [
  {
    title: "tour.gettingStarted",
    steps: [
      {
        id: "page",
        mode: "dim",
        text: "tour.theSidebarGroupsQuestsByCampaignChapterAnd",
      },
      {
        id: "select",
        mode: "dim",
        text: "tour.selectAQuestToSeeItsPropertiesOn",
      },
      {
        id: "create",
        mode: "ring",
        text: "tour.chooseNewNameABlankProjectAndConfirm",
      },
      {
        id: "rename",
        mode: "dim",
        text: "tour.doubleClickToRenameAndPressEnterNormally",
      },
      {
        id: "backup",
        mode: "dim",
        text: "tour.exportAJSONBackupBeforeSwitchingDevicesTry",
      },
      {
        id: "restore",
        mode: "ring",
        text: "tour.chooseImportBackupAndRestoreTheQuestBook",
      },
    ],
  },
  {
    title: "tour.resources",
    steps: [
      {
        id: "file",
        mode: "dim",
        text: "tour.openFileToFindTheMainPackAnd",
      },
      {
        id: "main",
        mode: "dim",
        text: "tour.chooseOneMainPackUseTheSampleOr",
      },
      {
        id: "append",
        mode: "dim",
        text: "tour.selectAppendAddOnsAndChooseTwoAdd",
      },
      {
        id: "addons",
        mode: "dim",
        text: "tour.selectTheRightArrowToSeeWhichAdd",
      },
      {
        id: "item",
        mode: "ring",
        text: "tour.openTheIconLibraryUnderAppearanceFindAn",
      },
      {
        id: "block",
        mode: "ring",
        text: "tour.importedBlocksWorkTooPickABlockTo",
      },
    ],
  },
  {
    title: "tour.editingInDetails",
    steps: [
      { id: "d-open", mode: "dim", text: "tour.doubleClickTheQuestNodeToEditIt" },
      { id: "d-stone", mode: "ring", text: "tour.clickNextToConditionsChooseCollectThenSelect" },
      { id: "d-diamond", mode: "ring", text: "tour.clickNextToRewardsChooseItemAndAdd" },
      { id: "d-count", mode: "ring", text: "tour.rightClickTheDiamondChooseQuantityEnter4" },
      {
        id: "d-choice",
        mode: "ring",
        text: "tour.chooseChoiceFromTheRewardsMenuReviewThe",
      },
      { id: "d-icon", mode: "ring", text: "tour.clickEditOpenTheIconLibraryAndSelect" },
      {
        id: "d-player",
        mode: "dim",
        text: "tour.closeDetailsSwitchToPlayerViewAndOpen",
      },
    ],
  },
  {
    title: "tour.buildingQuests",
    steps: [
      {
        id: "add",
        mode: "dim",
        text: "tour.doubleClickAnEmptySpotOnTheCanvas",
      },
      {
        id: "drag",
        mode: "dim",
        text: "tour.dragTheSelectedQuestOneGridSpaceTo",
      },
      {
        id: "link",
        mode: "dim",
        text: "tour.startAConnectionThenSelectTheNextQuest",
      },
      {
        id: "collect",
        mode: "ring",
        text: "tour.addACollectionConditionForFourStoneBlocks",
      },
      {
        id: "reward",
        mode: "ring",
        text: "tour.addAnItemRewardOfOneDiamond",
      },
      {
        id: "choice",
        mode: "ring",
        text: "tour.addAChoiceRewardSoPlayersCanPick",
      },
      {
        id: "random",
        mode: "ring",
        text: "tour.addARandomRewardGiveTheFirstEntry",
      },
      {
        id: "rarity",
        mode: "dim",
        text: "tour.setTheRewardToRareWeightsStillDetermine",
      },
      {
        id: "icon",
        mode: "ring",
        text: "tour.chooseABookAsTheQuestIcon",
      },
      {
        id: "visibility",
        mode: "dim",
        text: "tour.changeTheVisibilityRuleToControlWhenPlayers",
      },
    ],
  },
  {
    title: "tour.previewAndExport",
    steps: [
      {
        id: "player",
        mode: "dim",
        text: "tour.switchToPlayerViewToCheckTheQuest",
      },
      {
        id: "detail",
        mode: "dim",
        text: "tour.selectANodeToCheckTheConditionsAnd",
      },
      {
        id: "site-language",
        mode: "dim",
        text: "tour.changeTheSiteLanguageInTheTopBar",
      },
      {
        id: "preview-language",
        mode: "dim",
        text: "tour.changeThePreviewLanguageToSeeTheQuest",
      },
      {
        id: "validation",
        mode: "dim",
        text: "tour.selectTheWarningCountInTheTopBar",
      },
      {
        id: "export",
        mode: "ring",
        text: "tour.openExportAddOnAndCheckTheVersion",
      },
      {
        id: "install",
        mode: "dim",
        text: "tour.putTheStepsInOrderOpenTheMcaddon",
      },
    ],
  },
  {
    title: "tour.advanced",
    steps: [
      {
        id: "mode",
        mode: "dim",
        text: "tour.switchToAdvancedForMoreOptionsYouCan",
      },
      {
        id: "skin",
        mode: "dim",
        text: "tour.changeTheQuestBookSkinToSeeHow",
      },
      {
        id: "theme",
        mode: "dim",
        text: "tour.switchEditorThemesTheQuestBookKeepsIts",
      },
      {
        id: "background",
        mode: "dim",
        text: "tour.useTheSamplePNGAsTheQuestGraph",
      },
      {
        id: "bounty",
        mode: "dim",
        text: "tour.selectTheBountyBoardOnTheLeftAnd",
      },
      {
        id: "pool",
        mode: "dim",
        text: "tour.increaseThePoolWeightToMakeThisPool",
      },
      {
        id: "refresh",
        mode: "dim",
        text: "tour.changeTheIntervalBetweenScheduledBoardRefreshes",
      },
    ],
  },
  {
    title: "tour.more",
    steps: [
      { id: "m-search", mode: "ring", text: "tour.more.search" },
      { id: "m-box", mode: "dim", text: "tour.more.box" },
      { id: "m-link", mode: "ring", text: "tour.more.link" },
      { id: "m-recipe", mode: "ring", text: "tour.more.recipe" },
      { id: "m-full", mode: "dim", text: "tour.more.full" },
      { id: "m-menu", mode: "dim", text: ACCOUNTS ? "tour.more.menu" : "tour.more.menuBackup" },
    ],
  },
];

/** docs/spec/phone-tour.md §2.2 */
export const phoneChapters: readonly Chapter[] = [
  {
    title: "tour.phone.look",
    steps: [
      { id: "p-page", mode: "dim", text: "tour.phone.page" },
      { id: "p-canvas", mode: "dim", text: "tour.phone.canvas" },
      { id: "p-select", mode: "dim", text: "tour.phone.select" },
      { id: "p-player", mode: "dim", text: "tour.phone.player" },
    ],
  },
  {
    title: "tour.phone.quest",
    steps: [
      { id: "p-add", mode: "dim", text: "tour.phone.add" },
      { id: "p-title", mode: "dim", text: "tour.phone.title" },
      { id: "p-collect", mode: "ring", text: "tour.phone.collect" },
      { id: "p-reward", mode: "ring", text: "tour.phone.reward" },
      { id: "p-link", mode: "dim", text: "tour.phone.link" },
      { id: "p-claim", mode: "dim", text: "tour.phone.claim" },
    ],
  },
  {
    title: "tour.phone.install",
    steps: [
      { id: "p-target", mode: "dim", text: "tour.phone.target" },
      { id: "p-export", mode: "ring", text: "tour.phone.export" },
      { id: "p-install", mode: "dim", text: "tour.phone.order" },
      { id: "p-menu", mode: "dim", text: ACCOUNTS ? "tour.phone.menu" : "tour.phone.menuBackup" },
    ],
  },
];

// Most exercises only need the editable graph. Detail controls and player
// simulation come from the generated pack, as do bounties and the drag practice layer.
export function needsTourPreview(step: string) {
  return step.startsWith("d-") || ["player", "detail", "drag", "bounty", "pool", "refresh", "m-box", "p-player", "p-claim"].includes(step);
}
