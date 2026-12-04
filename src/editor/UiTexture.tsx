import { useId } from "react";
import { renderNineSlice, type Size, type TextureMetadata } from "./nineSlice";

export type Texture = { url: string; pixels: Size; metadata?: TextureMetadata };

export function UiTexture({ texture, width, height, tiled = false }: {
  texture: Texture; width: number; height: number; tiled?: boolean;
}) {
  const id = useId();
  const [pixelWidth, pixelHeight] = texture.pixels;
  if (width <= 0 || height <= 0) return null;
  const slices = texture.metadata ? renderNineSlice(texture.pixels, { ...texture.metadata, tiled: tiled || texture.metadata.tiled }, width, height) : [{
    source: { x: 0, y: 0, width: pixelWidth, height: pixelHeight },
    destination: { x: 0, y: 0, width, height }, tile: tiled,
  }];
  return <svg width={width} height={height} aria-hidden="true" className="json-ui-texture">
    {slices.map(({ source, destination, tile }, index) => {
      const viewBox = `${source.x} ${source.y} ${source.width} ${source.height}`;
      const image = <image href={texture.url} width={pixelWidth} height={pixelHeight} />;
      if (!tile) return <svg key={index} {...destination} viewBox={viewBox} preserveAspectRatio="none">{image}</svg>;
      const base = texture.metadata?.base_size ?? texture.pixels;
      const tileWidth = source.width * base[0] / pixelWidth;
      const tileHeight = source.height * base[1] / pixelHeight;
      const pattern = `${id}-${index}`;
      return <g key={index} transform={`translate(${destination.x},${destination.y})`}>
        <defs><pattern id={pattern} patternUnits="userSpaceOnUse" width={tileWidth} height={tileHeight} viewBox={viewBox}>{image}</pattern></defs>
        <rect width={destination.width} height={destination.height} fill={`url(#${pattern})`} />
      </g>;
    })}
  </svg>;
}
