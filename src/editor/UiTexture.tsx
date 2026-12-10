import { useId } from "react";
import { renderNineSlice, type Size, type TextureMetadata } from "./nineSlice";

export type Texture = { url: string; pixels: Size; metadata?: TextureMetadata };

export function UiTexture({ texture, width, height, tiled = false, color, crop }: {
  texture: Texture; width: number; height: number; tiled?: boolean; color?: [number, number, number];
  crop?: { x: number; y: number; width: number; height: number };
}) {
  const id = useId();
  const [pixelWidth, pixelHeight] = texture.pixels;
  if (width <= 0 || height <= 0) return null;
  const tint = color ? `${id}-tint` : undefined;
  const slices = crop ? [{
    source: crop, destination: { x: 0, y: 0, width, height }, tile: false,
  }] : texture.metadata ? renderNineSlice(texture.pixels, { ...texture.metadata, tiled: tiled || texture.metadata.tiled }, width, height) : [{
    source: { x: 0, y: 0, width: pixelWidth, height: pixelHeight },
    destination: { x: 0, y: 0, width, height }, tile: tiled,
  }];
  return <svg width={width} height={height} aria-hidden="true" className="json-ui-texture">
    {tint && color && <defs><filter id={tint} colorInterpolationFilters="sRGB"><feColorMatrix type="matrix"
      values={`${color[0]} 0 0 0 0 0 ${color[1]} 0 0 0 0 0 ${color[2]} 0 0 0 0 0 1 0`} /></filter></defs>}
    {slices.map(({ source, destination, tile }, index) => {
      const viewBox = `${source.x} ${source.y} ${source.width} ${source.height}`;
      const image = <image href={texture.url} width={pixelWidth} height={pixelHeight} filter={tint ? `url(#${tint})` : undefined} />;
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
