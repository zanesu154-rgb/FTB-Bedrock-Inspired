import { useEditor } from "../store/editorStore";
import { pickerName } from "./resourceNames";
import { useEffect, useState } from "react";
import { type NameShard, resolveName } from "../i18n/names";
import { fallback, registered, type SiteLocale } from "../i18n/registry";
import { publicUrl } from "../publicUrl";

const loads = new Map<string, Promise<NameShard | undefined>>();
async function load(id: string) {
  const response = await fetch(publicUrl("editor-art/names/" + id + ".json"));
  if (!response.ok) return;
  const data: NameShard = await response.json();
  if (data.locale === id && data.names && registered.some(row => row.id === id && row.source === data.source)) return data;
}

// The current two project languages already ship inline in the catalog.
// Dev builds can exercise a new shard without publishing its UI dictionary.
export function useResourceNames(locale: SiteLocale) {
  const override = import.meta.env.DEV && typeof window !== "undefined" ? new URLSearchParams(location.search).get("names") : null;
  const site = useEditor(state => state.siteLocale);
  const id = registered.find(row => row.id === override)?.id ?? (fallback("en_US").includes(site) ? locale : site);
  const bundled = !override && fallback("en_US").includes(id);
  const [shards, setShards] = useState<Record<string,NameShard>>({});
  useEffect(() => {
    if (bundled) return;
    let active = true;
    void Promise.all(fallback(id).map(code => {
      if (!loads.has(code)) loads.set(code, load(code).catch(() => undefined));
      return loads.get(code)!;
    })).then(rows => {
      if (active) setShards(Object.fromEntries(rows.flatMap(row => row ? [[row.locale, row]] : [])));
    });
    return () => { active = false; };
  }, [id, bundled]);
  return (kind: string, resource: string, original: string) => {
    if (!resource.startsWith("minecraft:") || bundled) return original;
    const result = resolveName(shards, id, kind + "/" + resource);
    return result.source === "id" || result.fallback ? pickerName(kind + "/" + resource.slice(10), id) ?? original : result.name;
  };
}
