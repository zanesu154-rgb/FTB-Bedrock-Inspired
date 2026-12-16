// Cap new pool entries without invalidating previously saved safe weights.
export const MAX_POOL_WEIGHT = 1_000_000;

export function inputInteger(text: string, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
  if (!/^[+-]?\d+$/.test(text.trim())) return;
  const value = Number(text);
  if (Number.isSafeInteger(value) && value >= min && value <= max) return value;
}
