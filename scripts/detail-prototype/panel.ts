import type { UiControl } from "../../src/export/jsonUi";

const collection = "container_items";
export const DETAIL_MARKER = "|detail:5a18e901|panel:01|";
const hover = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const details = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const view = (source: string, target: string) => ({
  binding_type: "view", source_property_name: source, target_property_name: target,
});
const has = (text: string) => `(not ((#hover_text - '${text}') = #hover_text))`;
const fixed = (x: number, y: number, w: number, h: number) => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y] as [number, number], size: [w, h] as [number, number],
});
const label = (text: string, x: number, y: number, w: number, color: [number, number, number]): UiControl => ({
  ...fixed(x, y, w, 18), type: "label", localize: true, text, color, layer: 3,
});
const button = (text: string, x: number, slot: number): UiControl => ({
  ...fixed(x, 100, 82, 22), type: "collection_panel", collection_name: collection, layer: 5,
  controls: [
    { face: { ...fixed(0, 0, 82, 22), type: "image", texture: "textures/tzgq/start_hover", alpha: 0.3, layer: 1 } },
    { title: label(text, 8, 4, 66, [1, 1, 1]) },
    { press: {
      ...fixed(0, 0, 82, 22), type: "button", collection_index: slot, layer: 5,
      bindings: [details], consume_hover_events: true, sound_name: "random.click", hover_control: "highlight",
      button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
        from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
      })),
      controls: [{ highlight: { ...fixed(0, 0, 82, 22), type: "image",
        texture: "textures/tzgq/start_hover", alpha: 0.2, layer: 5 } }],
    } },
  ],
});

export const detailPanel: UiControl = {
  type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 60,
  collection_index: 0, bindings: [details, hover, view(has(DETAIL_MARKER), "#visible")],
  controls: [
    { shield: {
      type: "image", size: ["100%", "100%"], layer: 0, texture: "textures/tzgq/chest_panel_shade", alpha: 0.7,
    } },
    { body: {
      type: "collection_panel", collection_name: collection, size: [224, 136], layer: 2,
      controls: [
        { frame: { ...fixed(0, 0, 224, 136), type: "image", texture: "textures/tzgq/start_canvas" } },
        { heading: label("tzgq.prototype.title", 12, 6, 194, [0.16, 0.16, 0.16]) },
        { goal: label("tzgq.prototype.goal", 15, 32, 110, [0.05, 0.9, 0.9]) },
        { reward: label("tzgq.prototype.reward", 125, 32, 92, [1, 0.65, 0.06]) },
        // Use the same slot-driven visibility binding as the in-game verified reward labels.
        ...["3/10", "4/10"].map((progress, index) => ({ [`progress_${index}`]: {
          ...label(`tzgq.prototype.progress_${index}`, 20, 54, 75, [1, 1, 1]),
          collection_index: 16, bindings: [hover, view(has(`|progress:${progress}|`), "#visible")],
        } })),
        { ready: {
          ...label("tzgq.prototype.ready", 125, 54, 80, [1, 1, 1]), collection_index: 16,
          bindings: [hover, view(has("|ready"), "#visible")],
        } },
        { claimed: {
          ...label("tzgq.prototype.claimed", 125, 54, 80, [0.5, 1, 0.45]), collection_index: 16,
          bindings: [hover, view(has("|claimed"), "#visible")],
        } },
        { claim_gate: {
          type: "collection_panel", collection_name: collection, ...fixed(0, 0, 224, 136), layer: 3,
          collection_index: 16, bindings: [details, hover, view(has("|ready"), "#visible")],
          controls: [{ claim: button("tzgq.prototype.claim", 122, 17) }],
        } },
        { back: button("tzgq.prototype.back", 16, 18) },
      ],
    } },
  ],
};
