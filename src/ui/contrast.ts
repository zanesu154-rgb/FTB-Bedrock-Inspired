export const minimumTextContrast = 4.5;

export function contrastRatio(first: string, second: string): number {
  function luminance(hex: string) {
    const channels = [1, 3, 5].map(start => {
      const srgb = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
      return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
