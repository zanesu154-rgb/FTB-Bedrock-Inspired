/** Temporary config-id cap. The spec says ids are length-limited but gives no number. */
export const CONFIG_ID_MAX = 32;

export const RESOURCE_ID_MAX = 128;

/**
 * Placeholder maximum for a dynamic-property identifier.
 * UNMEASURED — replace after measuring on the target Minecraft client.
 * Listed in the README under 待实测项. Not the 8 KiB record budget.
 */
export const DP_KEY_MAX = 64;

export const NODE_BUDGET = 24;
export const EDGE_BUDGET = 32;

/** Editor warning only. Not a measured ActionForm limit. */
export const BUTTON_WARN = 256;

export const EDITOR_SCHEMA_VERSION = 1;
