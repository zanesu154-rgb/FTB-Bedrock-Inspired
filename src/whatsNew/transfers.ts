// Keep the guard alive even if a dialog is dismissed during its async work.
let active = 0;
export const transferring = () => active > 0;
export async function transfer<T>(job: Promise<T>): Promise<T> {
  active++;
  try { return await job; }
  finally { active--; }
}
