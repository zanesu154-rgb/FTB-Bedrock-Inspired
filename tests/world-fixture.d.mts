/** Key and value of one change of the database; no value deletes the key. */
export type Change = [key: string, value?: Uint8Array];
export function dynamicProperties(packs: Record<string, Record<string, string | number | boolean>>): Uint8Array;
export function table(changes: Change[], order: number, compression?: 0 | 2 | 4): Uint8Array;
export function log(changes: Change[], order: number): Uint8Array;
export function world(files: Record<string, Uint8Array>): Uint8Array;
