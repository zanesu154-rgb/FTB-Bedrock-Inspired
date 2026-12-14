import { loadNameShards, pickerName } from "./resourceNames";
import { useEffect, useState } from "react";
import { type NameShard, resolveName } from "../i18n/names";
import { fallback, registered, type SiteLocale } from "../i18n/registry";

// The two base languages already ship inline in the catalog.
// Dev builds can exercise a new shard without publishing its UI dictionary.
export function useResourceNames(locale: SiteLocale) {
  const override = import.meta.env.DEV && typeof window !== "undefined" ? new URLSearchParams(location.search).get("names") : null;
  const id = registered.find(row => row.id === override)?.id ?? locale;
  const bundled = !override && fallback("en_US").includes(id);
  const [shards, setShards] = useState<Record<string,NameShard>>({});
  useEffect(() => {
    if (bundled) return;
    let active = true;
    void loadNameShards(id).then(rows => {
      if (active) setShards(rows);
    });
    return () => { active = false; };
  }, [id, bundled]);
  return (kind: string, resource: string, original: string) => {
    if (!resource.startsWith("minecraft:") || bundled) return original;
    const result = resolveName(shards, id, kind + "/" + resource);
    return result.source === "id" || result.fallback ? pickerName(kind + "/" + resource.slice(10), id) ?? original : result.name;
  };
}
