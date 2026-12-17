import { expect, it } from "vitest";
import { NORMALIZED_HOVER } from "../../src/export/statusBadge";
import { buildHudScreenUi } from "../../src/export/toastUi";
import { hasChainedSubtraction, subtractAll } from "../../src/export/uiExpression";

it("groups hover cleanup and all three bounty-enabled toast kinds from the left", () => {
  expect(subtractAll("#x")).toBe("#x");
  expect(subtractAll("#x", "'a'", "'b'")).toBe("((#x - 'a') - 'b')");
  expect(NORMALIZED_HOVER).toBe("(((#hover_text - '§f') - '§o') - '§r')");
  const hud = JSON.stringify(buildHudScreenUi(false, 3, true));
  expect(hud).toContain("(((#tzgq_kind - 'q') - 'b') - 'f')");
});

it("counts only binary subtraction within each parenthesis group", () => {
  for (const expr of ["a-b-c", "(not ((#a - ('%.7s' * #a) - 'b') = #a))", "(a - -2 - 3)"]) {
    expect(hasChainedSubtraction(expr), expr).toBe(true);
  }
  for (const expr of ["((a-b)-(c-d))", "(a - -2)", "(-1 - 2)", "(#a - 'a-b-()||')", "(a-b) = (c-d)"]) {
    expect(hasChainedSubtraction(expr), expr).toBe(false);
  }
});
