import { encodePNG } from "../export/png";
import { fields } from "./textureAtlas";
import type { Pixels } from "./textureAsset";

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Transform = (point: Vec3) => Vec3;
type Direction = "north" | "south" | "east" | "west" | "up" | "down";
type Face = { points: [Vec3, Vec3, Vec3]; uv: Vec2; size: Vec2; rotation: number; material: string; shade: number };
const size = 64;
/** How long an upright edge is next to a slanted one. The same as in cubeIcon and the artwork of the game, 34 to 28. */
const UPRIGHT = 34 / 28;
const directions = ["north", "south", "east", "west", "up", "down"] as const;
const zero: Vec3 = [0, 0, 0];

function vector(value: unknown, length: 2): Vec2 | undefined;
function vector(value: unknown, length: 3): Vec3 | undefined;
function vector(value: unknown, length: number) {
  return Array.isArray(value) && value.length === length &&
    value.every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 65536) ? value : undefined;
}

function rotate(value: unknown, pivot: Vec3): Transform {
  const rotation = vector(value, 3);
  if (!rotation?.some(Boolean)) return point => point;
  const [ax, ay, az] = rotation.map(n => n * Math.PI / 180);
  const [sx, sy, sz] = [Math.sin(ax), Math.sin(ay), Math.sin(az)];
  const [cx, cy, cz] = [Math.cos(ax), Math.cos(ay), Math.cos(az)];
  return ([px, py, pz]) => {
    const x = px - pivot[0], y = py - pivot[1], z = pz - pivot[2];
    const ry = y * cx - z * sx, rz = y * sx + z * cx;
    const rx = x * cy + rz * sy;
    return [rx * cz - ry * sz + pivot[0], rx * sz + ry * cz + pivot[1], -x * sy + rz * cy + pivot[2]];
  };
}

/** Interpret constant and simple block-state comparisons only, without evaluating add-on code. */
function stateCondition(value: unknown, states: Record<string, unknown>): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return;
  const match = /^(!\s*)?(?:q|query)\.block_state\(\s*['"]([^'"]+)['"]\s*\)(?:\s*(==|!=|>=|<=|>|<)\s*(true|false|-?\d+(?:\.\d+)?|'[^']*'|"[^"]*"))?$/.exec(value.trim());
  if (!match) return;
  const [, negated, key, op, literal] = match;
  const state = states[key];
  if (state === undefined) return;
  if (!op) return negated ? !state : Boolean(state);
  if (negated) return;
  const expected = literal === "true" ? true : literal === "false" ? false :
    /^['"]/.test(literal) ? literal.slice(1, -1) : Number(literal);
  if (op === "==") return state === expected;
  if (op === "!=") return state !== expected;
  if (typeof state !== "number" || typeof expected !== "number") return;
  if (op === ">") return state > expected;
  if (op === "<") return state < expected;
  return op === ">=" ? state >= expected : state <= expected;
}

export function defaultBlockVisual(definition: Record<string, unknown>, components: Record<string, unknown>) {
  const declared = fields(fields(definition.description).states);
  const states = Object.fromEntries(Object.entries(declared).map(([key, value]) =>
    [key, Array.isArray(value) ? value[0] : fields(value).min]));
  states["minecraft:cardinal_direction"] ??= "north";
  states["minecraft:facing_direction"] ??= "north";
  let defaults = components;
  if (Array.isArray(definition.permutations)) for (const permutation of definition.permutations.map(fields)) {
    if (stateCondition(permutation.condition, states) === true) defaults = { ...defaults, ...fields(permutation.components) };
  }
  const item = fields(defaults["minecraft:item_visual"]);
  const geometry = item.geometry ?? defaults["minecraft:geometry"];
  return {
    model: typeof geometry === "string" ? geometry : fields(geometry).identifier,
    materials: fields(item.material_instances ?? defaults["minecraft:material_instances"]),
    transform: fields(defaults["minecraft:transformation"]),
    boneVisible: (name: string) => stateCondition(fields(fields(geometry).bone_visibility)[name], states) !== false,
  };
}

export function faceMaterial(materials: Record<string, unknown>, name: string) {
  const direct = materials[name];
  return fields(typeof direct === "string" ? materials[direct] : direct ?? materials["*"]);
}

/** Convert Bedrock per-face and box UVs to textured quads. Coordinates are in model pixels. */
function modelFaces(model: Record<string, unknown>, visual: ReturnType<typeof defaultBlockVisual>): Face[] {
  if (!Array.isArray(model.bones)) return [];
  const bones = model.bones.slice(0, 256).map(fields);
  const byName = new Map(bones.map(bone => [bone.name, bone]));
  const block = visual.transform;
  const pivot: Vec3 = [0, 8, 0];
  const blockRotate = rotate(block.rotation, pivot);
  const translation = vector(block.translation, 3) ?? zero;
  const scale = vector(block.scale, 3) ?? [1, 1, 1];
  const projectBlock: Transform = point => {
    const scaled = point.map((value, i) => (value - pivot[i]) * scale[i] + pivot[i]) as Vec3;
    return blockRotate(scaled).map((value, i) => value + translation[i] * 16) as Vec3;
  };
  const faces: Face[] = [];
  let cubeCount = 0;
  for (const bone of bones) {
    if (!Array.isArray(bone.cubes)) continue;
    const transforms: Transform[] = [];
    const seen = new Set<typeof bone>();
    let parent: typeof bone | undefined = bone;
    let hidden = false;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      if (typeof parent.name === "string" && !visual.boneVisible(parent.name)) { hidden = true; break; }
      transforms.push(rotate(parent.rotation, vector(parent.pivot, 3) ?? zero));
      parent = byName.get(parent.parent);
    }
    if (hidden) continue;
    for (const raw of bone.cubes) {
      if (++cubeCount > 512) return faces;
      const cube = fields(raw);
      const origin = vector(cube.origin, 3), dimensions = vector(cube.size, 3);
      if (!origin || !dimensions || dimensions.some(n => n < 0)) continue;
      const [w, h, d] = dimensions;
      const inflate = typeof cube.inflate === "number" && Number.isFinite(cube.inflate) ? cube.inflate : 0;
      const [x, y, z] = origin.map(n => n - inflate);
      const [X, Y, Z] = origin.map((n, i) => n + dimensions[i] + inflate);
      const points: Record<Direction, Face["points"]> = {
        north: [[X, Y, z], [x, Y, z], [X, y, z]],
        south: [[x, Y, Z], [X, Y, Z], [x, y, Z]],
        east: [[X, Y, Z], [X, Y, z], [X, y, Z]],
        west: [[x, Y, z], [x, Y, Z], [x, y, z]],
        up: [[x, Y, z], [X, Y, z], [x, Y, Z]],
        down: [[x, y, Z], [X, y, Z], [x, y, z]],
      };
      const uvBox = vector(cube.uv, 2);
      const [u, v] = uvBox ?? [0, 0];
      const boxOrigins: Record<Direction, Vec2> = {
        west: [u, v + d], north: [u + d, v + d], east: [u + d + w, v + d],
        south: [u + 2 * d + w, v + d], up: [u + d, v], down: [u + d + w, v],
      };
      const faceUv = fields(cube.uv);
      const local = rotate(cube.rotation, vector(cube.pivot, 3) ?? vector(bone.pivot, 3) ?? zero);
      for (const direction of directions) {
        const entry = fields(faceUv[direction]);
        const bounds: Vec2 = direction === "up" || direction === "down" ? [w, d] :
          direction === "east" || direction === "west" ? [d, h] : [w, h];
        const uv = uvBox ? boxOrigins[direction] : vector(entry.uv, 2);
        if (!uv || bounds.some(n => n === 0)) continue;
        const dimensions = vector(entry.uv_size, 2) ?? bounds;
        const corners = points[direction].map(point => projectBlock(transforms.reduce((point, turn) => turn(point), local(point)))) as Face["points"];
        const [a, b, c] = corners;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const normal = Math.hypot(nx, ny, nz);
        if (!normal) continue;
        faces.push({
          points: corners, uv, size: dimensions,
          rotation: typeof entry.uv_rotation === "number" ? entry.uv_rotation : 0,
          material: typeof entry.material_instance === "string" ? entry.material_instance : direction,
          shade: (0.68 * Math.abs(nx) + Math.abs(ny) + 0.83 * Math.abs(nz)) / normal,
        });
      }
    }
  }
  return faces;
}

export async function blockGeometryIcon(
  model: Record<string, unknown>, visual: ReturnType<typeof defaultBlockVisual>,
  loadTexture: (material: string) => Promise<Pixels | undefined>,
): Promise<Uint8Array | undefined> {
  const faces = modelFaces(model, visual);
  if (!faces.length) return;
  const names = [...new Set(faces.map(face => face.material))];
  const textures = new Map(await Promise.all(names.map(async name => [name, await loadTexture(name)] as const)));
  const description = fields(model.description);
  const atlasWidth = Number(description.texture_width) || 16;
  const atlasHeight = Number(description.texture_height) || 16;
  const screen = (point: Vec3): Vec3 => [point[0] + point[2], (point[0] - point[2]) / 2 - point[1] * UPRIGHT, point[0] + point[1] - point[2]];
  const projected = faces.map(face => ({ ...face, points: face.points.map(screen) as Face["points"] }));
  const vertices = projected.flatMap(({ points: [a, b, c] }) => [a, b, c, [b[0] + c[0] - a[0], b[1] + c[1] - a[1]]]);
  const xs = vertices.map(p => p[0]), ys = vertices.map(p => p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  if (!(width > 0 && height > 0)) return;
  const scale = Math.min((size - 8) / width, (size - 2) / height);
  const offsetX = (size - width * scale) / 2, offsetY = (size - height * scale) / 2;
  const rgba = new Uint8Array(size * size * 4);
  const depth = new Float64Array(size * size).fill(-Infinity);
  let painted = false;
  for (const face of projected) {
    const tex = textures.get(face.material);
    if (!tex) continue;
    const [a, b, c] = face.points.map(([x, y, z]) => [(x - left) * scale + offsetX, (y - top) * scale + offsetY, z] as Vec3);
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
    const determinant = ux * vy - uy * vx;
    if (Math.abs(determinant) < 1e-7) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0], b[0] + c[0] - a[0])));
    const x1 = Math.min(size, Math.ceil(Math.max(a[0], b[0], c[0], b[0] + c[0] - a[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1], b[1] + c[1] - a[1])));
    const y1 = Math.min(size, Math.ceil(Math.max(a[1], b[1], c[1], b[1] + c[1] - a[1])));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - a[0], dy = y + 0.5 - a[1];
      const u = (dx * vy - dy * vx) / determinant, v = (ux * dy - uy * dx) / determinant;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const distance = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
      const index = y * size + x;
      if (distance <= depth[index]) continue;
      const [s, t] = face.rotation === 90 ? [v, 1 - u] : face.rotation === 180 ? [1 - u, 1 - v] :
        face.rotation === 270 ? [1 - v, u] : [u, v];
      const tx = Math.floor((face.uv[0] + Math.min(s, 0.999999) * face.size[0]) * tex.width / atlasWidth);
      const ty = Math.floor((face.uv[1] + Math.min(t, 0.999999) * face.size[1]) * tex.height / atlasHeight);
      if (tx < 0 || ty < 0 || tx >= tex.width || ty >= tex.height) continue;
      const source = (ty * tex.width + tx) * 4, alpha = tex.rgba[source + 3];
      if (!alpha) continue;
      for (let channel = 0; channel < 3; channel++) rgba[index * 4 + channel] = Math.round(tex.rgba[source + channel] * face.shade);
      rgba[index * 4 + 3] = alpha;
      depth[index] = distance;
      painted = true;
    }
  }
  return painted ? encodePNG(rgba, size, size, 3) : undefined;
}
