import { CONFIG_ID_MAX, RESOURCE_ID_MAX } from "./limits";

export function isConfigId(value: string): boolean {
  return new RegExp(`^[a-z0-9_]{1,${CONFIG_ID_MAX}}$`).test(value);
}

export function isResourceId(value: string): boolean {
  return value.length <= RESOURCE_ID_MAX && /^[a-z0-9_]+:[a-z0-9_./]+$/.test(value);
}

export function isLangKey(value: string): boolean {
  return /^[a-z0-9_.]+$/.test(value);
}
