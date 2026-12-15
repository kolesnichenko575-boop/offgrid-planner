// The visitor's plan, kept in this browser only (localStorage). Page code and the
// assistant's site actions both change it through here, so the page always redraws and
// every assistant change can be undone.
import { PRESETS, cleanSystem, cleanDevices } from "./core.js";

const KEY = "offgrid-planner-v1";
const listeners = new Set();
let state = load();

function load() {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null");
    if (s?.system) return { system: cleanSystem(s.system), devices: cleanDevices(s.devices), preset: s.preset ?? null, example: false };
  } catch { /* fall back to the example */ }
  return { system: { ...PRESETS.van.system }, devices: PRESETS.van.devices.map((d) => ({ ...d })), preset: "van", example: true };
}
function save() {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep in memory */ }
}
function emit(source) { for (const f of listeners) f(state, source); }

export const store = {
  get: () => structuredClone(state),
  subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
  setSystem(patch, source = "page") {
    state = { ...state, system: cleanSystem({ ...state.system, ...patch }), example: false };
    save(); emit(source);
  },
  setDevices(list, source = "page") {
    state = { ...state, devices: cleanDevices(list), example: false };
    save(); emit(source);
  },
  usePreset(name, source = "page") {
    const p = PRESETS[name];
    if (!p) throw new Error(`Unknown preset "${name}". Use one of: ${Object.keys(PRESETS).join(", ")}.`);
    state = { system: { ...p.system }, devices: p.devices.map((d) => ({ ...d })), preset: name, example: false };
    save(); emit(source);
  },
  snapshot: () => structuredClone(state),
  restore(snap, source = "undo") { state = structuredClone(snap); save(); emit(source); },
};
