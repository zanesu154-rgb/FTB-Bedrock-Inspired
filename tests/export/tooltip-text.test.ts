import { expect, it } from "vitest";
import { DEFAULT_TOOLTIP_VIEWPORT, tooltipBounds, tooltipContents, tooltipContentWidth, wrapTooltipKeys } from "../../src/export/detailUi";
import { textWidth, TOOLTIP_MAX_WIDTH, wrapTooltipText } from "../../src/export/tooltipText";
import type { LangPack } from "../../src/schema/lang";

it("wraps CJK tooltip text without splitting quantities or starting lines with punctuation", () => {
  const text = "§o接取后等 30 秒游戏时间。未持有 64 个圆石时应失败并扣 1 声望。红叉告示牌会保留，进详情取消后开始 15 秒补位倒计时。§r";
  const lines = wrapTooltipText(text, 165).split("\n");
  expect(lines.length).toBeGreaterThan(1);
  const plain = lines.map(line => line.replace(/§./g, ""));
  expect(plain.some(line => line.includes("1 声望。"))).toBe(true);
  expect(plain.some(line => line.includes("64 个圆石"))).toBe(true);
  expect(plain.some(line => line.includes("30 秒"))).toBe(true);
  expect(plain.every(line => !/^[，。！？、；：）》」】]/.test(line))).toBe(true);
  expect(lines.every(line => line.startsWith("§o"))).toBe(true);
  expect(wrapTooltipText("没有额外条件。", 165)).toBe("没有额外条件。");
});

it("shares the same wrapped column for localized tooltip labels while keeping the source copy", () => {
  const language: LangPack = {
    zh_CN: { label: "扣掉 1 声望之后会成为一个陷阱。" },
    en_US: { label: "Lose 1 reputation when you trigger the trap." },
  };
  const input = [{ label: { type: "label", text: "label", localize: true } }];
  const contents = tooltipContents(input, "top_left", 58, language);
  const label = contents[1].body_text.controls?.[0].label;
  // The game fits the frame to the lines of the language in use.
  expect(contents[0].background.size).toEqual(["100%sm + 8px", "100%sm + 8px"]);
  expect(contents[1].body_text.size).toEqual(["100%c", "100%c"]);
  expect(label?.size).toBeUndefined();
  expect(label?.max_size).toEqual([58, 400]);
  expect(label?.text).toBe("tzgq.hover.58.label");
  expect(language.zh_CN[label!.text!]).toContain("\n");
  expect(language.en_US[label!.text!]).toContain("\n");
  expect(language.zh_CN.label).toBe("扣掉 1 声望之后会成为一个陷阱。");
  // Languages generated after the layout wrap their own text, not a copy of the English one.
  const french = { label: "Perdez 1 point de réputation en déclenchant le piège.", "tzgq.hover.58.label": language.en_US["tzgq.hover.58.label"] };
  wrapTooltipKeys(french, Object.keys(language.en_US));
  expect(french["tzgq.hover.58.label"].replaceAll("\n", " ")).toBe(french.label);
});

it("breaks lines between words in every alphabet", () => {
  for (const text of ["Перезарядка после завершения контракта", "Nhiệm vụ thưởng đã được làm mới", "Récompense déjà récupérée après l’échec"]) {
    expect(wrapTooltipText(text, 70).split(/\s+/)).toEqual(text.split(" "));
  }
});

it("measures Bedrock glyph advances consistently across styles and languages", () => {
  expect(textWidth("§e6 × §r面包")).toBe(6 + 4 + 6 + 4 + 18);
  expect(textWidth("il!.,:;'|")).toBe(27);
  expect(textWidth("Éき한")).toBe(24);
  const title = "Choose 1 of §e3§r rewards";
  expect(wrapTooltipText(title, tooltipContentWidth([title]))).toBe(title);
});

it("moves the quantity and first item word as a unit even in very narrow columns", () => {
  for (let width = 1; width <= TOOLTIP_MAX_WIDTH; width++) {
    for (const item of ["6 × Bread", "6 × §eBread§r", "16 × §e§bOak"]) {
      expect(wrapTooltipText("- Reward " + item, width)).toContain(item);
    }
  }
  expect(wrapTooltipText("- Reward 6 × Bread", 60)).toBe("- Reward\n6 × Bread");
});

it("flips a full-width tooltip to the left and keeps it inside the viewport", () => {
  const x = DEFAULT_TOOLTIP_VIEWPORT.maxX - 20;
  const lines = ["W".repeat(80)];
  expect(tooltipContentWidth(lines)).toBe(220);
  const bounds = tooltipBounds(x, 25, lines);
  expect(bounds.anchor).toBe("top_right");
  expect(x + bounds.offsetX).toBeLessThanOrEqual(x);
  expect(x + bounds.offsetX - bounds.width).toBeGreaterThanOrEqual(DEFAULT_TOOLTIP_VIEWPORT.minX);
});
