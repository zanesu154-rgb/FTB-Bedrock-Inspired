/** Mirror of compactCount in public/template/Quests_BP/scripts/ui/chestDetail.js (kept equal by a test). */
export function compactCount(value: number): string {
  if (!Number.isFinite(value) || Math.abs(value) < 1000) return String(value);
  const [unit, size] = Math.abs(value) >= 1e6 ? ["m", 1e6] : ["k", 1e3];
  const tenths = Math.trunc(value / (size / 10));
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}${unit}`;
}
