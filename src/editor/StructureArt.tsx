import { structureView, type StructureRoom } from "../guide/structure";
import type { BlockGrid } from "../schema/structureShape";
import { uiText } from "../ui/siteLanguage";
import { gameIcon } from "./guide/gameIcon";
import { LayeredPicture, useItemDescription, type PictureLayer } from "./RecipePicture";

const plainCube = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M32 1 60 15 32 29 4 15Z" fill="#c9c4b8"/><path d="M4 15 32 29V63L4 49Z" fill="#a19c90"/><path d="M60 15 32 29V63L60 49Z" fill="#7b776d"/></svg>');

/** One block where the game draws its icon. */
export function useBlockLayer() {
  const describe = useItemDescription();
  return (id: string, x: number, y: number, size: number): PictureLayer => ({ url: describe(id).icon || plainCube, ...gameIcon(id, x, y, size) });
}

/** A block picture as the game shows it. */
export function StructureArt({ part, room, scale }: { part: BlockGrid; room?: StructureRoom; scale?: number }) {
  const layer = useBlockLayer(), { size, width, height, cells } = structureView(part, room);
  if (!cells.length) return <span className="guide-block-empty">{uiText("ui.guide.structure.empty")}</span>;
  return <LayeredPicture width={width} height={height} scale={scale} layers={cells.map(({ block, x, y }) => layer(part.blockIds[block], x, y, size))} />;
}
