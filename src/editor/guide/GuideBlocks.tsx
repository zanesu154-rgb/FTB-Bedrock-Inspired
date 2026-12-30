import { useState, type CSSProperties } from "react";
import { backgroundDigest } from "../../export/background";
import { addParts, changeParts, freeBlocks } from "../../guide/edit";
import { BLOCK_SPACE, BLOCK_WIDTH, blockSize, blockWords, guideLayout } from "../../guide/blocks";
import { GUIDE_BOOK } from "../../guide/layout";
import { GUIDE_LIMITS, type Guide, type GuideBlock, type GuidePart } from "../../guide/schema";
import { structureView, type Structure } from "../../guide/structure";
import type { SiteLocale } from "../../i18n/registry";
import type { LangPack } from "../../schema/lang";
import type { Recipe } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { McText } from "../mcText";
import { RecipeDialog } from "../RecipeDialog";
import { LayeredPicture, RecipeCanvas, useItemDescription } from "../RecipePicture";
import { StationImageDialog, type CroppedImage } from "../StationImageDialog";
import { useGuideView, validPlace } from "./place";

const Words = ({ lines }: { lines: string[] }) => <>{lines.map((line, index) => <span key={index} className="guide-block-line">{line ? <McText text={line} /> : "\u00a0"}</span>)}</>;

const plainCube = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M32 1 60 15 32 29 4 15Z" fill="#c9c4b8"/><path d="M4 15 32 29V63L4 49Z" fill="#a19c90"/><path d="M60 15 32 29V63L60 49Z" fill="#7b776d"/></svg>');
/** The icons of the site show a cube a little smaller than those of the game. */
const SITE_CUBE = 0.442 / 0.4375;
function StructureArt({ part }: { part: Structure }) {
  const describe = useItemDescription(), { size, width, height, cells } = structureView(part), side = size * SITE_CUBE, edge = (side - size) / 2;
  if (!cells.length) return <span className="guide-block-empty">{uiText("ui.guide.structure.empty")}</span>;
  const icons = part.blockIds.map(id => describe(id).icon || plainCube);
  return <LayeredPicture width={width} height={height} layers={cells.map(({ block, x, y }) => ({ url: icons[block], x: x - edge, y: y - edge, width: side, height: side }))} />;
}

/** A recipe or a picture with the words above and below it, as high as the checks count it. */
export function GuideBlockArt({ part, lang, locale }: { part: GuideBlock; lang: LangPack; locale: SiteLocale }) {
  const { config: { stations }, backgroundUrls } = useEditor();
  const { width, height, scale } = blockSize(part, stations), { title, caption } = blockWords(part, lang, locale, stations);
  const place: CSSProperties = { width, height, marginLeft: (BLOCK_WIDTH - width) / 2 };
  return <span className="guide-block" style={{ width: BLOCK_WIDTH, marginLeft: (GUIDE_BOOK.page - BLOCK_WIDTH) / 2, padding: `${BLOCK_SPACE.top}px 0 ${BLOCK_SPACE.bottom}px` }}>
    <Words lines={title} />
    <span className="guide-block-art" style={place}>{part.kind === "image" ? <img src={backgroundUrls[part.assetId]} alt="" draggable={false} />
      : part.kind === "structure" ? <StructureArt part={part} />
      : <span style={{ transform: scale < 1 ? `scale(${scale})` : undefined }}><RecipeCanvas recipe={part.recipe} layout={guideLayout(part.recipe, stations)} /></span>}</span>
    {caption.length > 0 && <span className="guide-block-caption" style={{ paddingTop: BLOCK_SPACE.words }}><Words lines={caption} /></span>}
  </span>;
}

/** The window for a new or a chosen recipe or picture. */
export function GuideBlockDialog({ guide }: { guide: Guide }) {
  const { place: open, block, openBlock, choose } = useGuideView(), place = validPlace(guide, open);
  const { lang, editGuide, saveBackground } = useEditor();
  const [problem, setProblem] = useState("");
  const entry = place.kind === "entry" && guide.entries.find(item => item.id === place.id);
  if (!entry || !block) return null;
  const { page, index, kind } = block, parts = entry.pages[page]?.parts ?? [], current = index === undefined ? undefined : parts[index];
  if (kind === "structure") return null;
  const close = () => { openBlock(); setProblem(""); };
  /** Takes the place of the chosen part, or goes to the end of the page. */
  const put = (made: GuidePart[], texts = lang) => {
    if (current) editGuide(changeParts(guide, entry.id, page, list => list.flatMap(item => item === current ? made : item)), texts);
    else if (made.length) editGuide(addParts(guide, entry.id, page, ...made), texts);
    if (made.length) choose({ page, index: index ?? parts.length }); else choose();
  };
  if (kind === "recipe") {
    const recipes = current?.kind === "recipe" ? [current.recipe] : undefined;
    const save = (next: Recipe[], strings: LangPack) => {
      const texts = { ...lang };
      for (const [locale, own] of Object.entries(strings)) texts[locale] = { ...texts[locale], ...own };
      put(next.map(recipe => ({ kind: "recipe", recipe })), texts);
    };
    return <RecipeDialog start={recipes ? 0 : "new"} onClose={close}
      owner={{ quest: { id: entry.id, conditions: [], ...(recipes ? { recipes } : {}) }, namespace: "guide." + entry.id, save, guide: { limit: Math.min(freeBlocks(parts) + (recipes ? 1 : 0), GUIDE_LIMITS.blocks) } }} />;
  }
  const picture = async ({ bytes, width, height }: CroppedImage) => {
    const assetId = "img_" + (await backgroundDigest(bytes)).slice(0, 28);
    const issue = useEditor.getState().backgroundFiles[assetId] ? null : await saveBackground(assetId, bytes);
    if (issue) return setProblem(issue);
    put([{ kind: "image", assetId, width, height, ...(current?.kind === "image" && current.textKey ? { textKey: current.textKey } : {}) }]);
    close();
  };
  return problem ? <Modal title={uiText("ui.guide.image")} onClose={close} onSubmit={close} hideCancel footer={<button className="primary">{uiText("ui.confirm")}</button>}><p role="alert" className="error">{problem}</p></Modal>
    : <StationImageDialog limit={[GUIDE_LIMITS.imageWidth, GUIDE_LIMITS.imageHeight]} hint="ui.guide.imageHint" onClose={close} onDone={image => void picture(image)} />;
}

export const partName = (part: GuidePart) => uiText(part.kind === "line" ? "ui.guide.line" : part.kind === "recipe" ? "ui.recipes" : part.kind === "image" ? "ui.guide.image" : part.kind === "structure" ? "ui.guide.structure" : "ui.guide.text");
export const blockKinds = ["recipe", "image", "structure"] as const;
/** Recipes and pictures have a window. Blocks are laid in the panel beside the book, or below it on a phone. */
export const showSettings = () => window.dispatchEvent(new Event("tzgq:inspect-quest"));
