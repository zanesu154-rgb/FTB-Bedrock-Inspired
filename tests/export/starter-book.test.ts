import { expect, it } from "vitest";
import { COMPLETION_TOAST_SETTING, SETTINGS_SCRIPT, STARTER_BOOK_SETTING, TOAST_MAX_VISIBLE_DEFAULT, TOAST_MAX_VISIBLE_SETTING, TOAST_STYLE_SETTING } from "../../src/export/contract";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it.each([undefined, false])("exports the starter book setting %s", async grantStarterBook => {
  const { lang, skin } = context();
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(), grantStarterBook,
  });
  expect(new TextDecoder().decode(files.get(SETTINGS_SCRIPT))).toBe(
    `export const ${STARTER_BOOK_SETTING} = ${grantStarterBook !== false};\nexport const ${COMPLETION_TOAST_SETTING} = true;\nexport const ${TOAST_STYLE_SETTING} = "auto";\nexport const ${TOAST_MAX_VISIBLE_SETTING} = ${TOAST_MAX_VISIBLE_DEFAULT};\n`,
  );
});
