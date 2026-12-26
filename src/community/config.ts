const given = typeof window === "undefined" ? undefined : (window as { __btbCommunity?: string }).__btbCommunity;
export const API = (
  given ||
  import.meta.env.VITE_COMMUNITY_API ||
  "https://btb-community.up.railway.app"
).replace(/\/$/, "");
export const SITE_KEY = import.meta.env.VITE_HCAPTCHA_SITE_KEY || "623cfbe0-2ef0-431a-a0ee-c182e2ec1a3e";
export const INDEX =
  import.meta.env.VITE_COMMUNITY_INDEX ||
  "https://zanesu154-rgb.github.io/BTB-Community/community/index.json";
