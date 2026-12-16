// Off-Grid Planner's website actions. Reads are shared with partner sites through the
// action bridge; writes change only the visitor's own plan on this page, and the page
// then shows an Undo button (page code, not a prompt rule).
import { plan, PRESETS, TYPICAL, WEATHER, CHEMISTRY } from "./js/core.js";
import { store } from "./js/store.js";
import { fetchSun, ATTRIBUTION } from "./js/sun.js";

const systemProps = {
  capacityWh: { type: "number", description: "Battery capacity in Wh as rated. For amp-hours, multiply by the volts (200 Ah x 12.8 V = 2560 Wh)." },
  chemistry: { type: "string", enum: Object.keys(CHEMISTRY), description: "lifepo4 (90 % usable) or agm (lead-acid, 50 % usable)." },
  socPct: { type: "number", description: "Charge now, 0-100 %." },
  solarW: { type: "number", description: "Total solar panel watts." },
  weather: { type: "string", enum: Object.keys(WEATHER).filter((k) => k !== "forecast"), description: "overcast = 1 peak sun hour, mixed = 3, sunny = 5. For a real forecast use use_sun_forecast instead." },
  chargeWhPerDay: { type: "number", description: "Wh per day from driving (alternator/DC-DC), shore power or a generator. 0 if none." },
};
const deviceSchema = { type: "array", maxItems: 30, items: { type: "object", properties: {
  name: { type: "string" }, watts: { type: "number", description: "Average watts while on." }, hours: { type: "number", description: "Hours on per day, 0-24." } },
  required: ["name", "watts", "hours"] } };

function offerUndo(before, what) {
  globalThis.document?.dispatchEvent(new CustomEvent("offgrid:undo", { detail: { before, what } }));
}
const write = (fn) => (args) => { const before = store.snapshot(); fn(args); offerUndo(before, fn.name); return summary(); };
const writeAsync = (name, fn) => async (args) => { const before = store.snapshot(); await fn(args); offerUndo(before, name); return summary(); };
const placeSchema = { type: "object", properties: { place: { type: "string", description: "Town (\"Odesa\", \"Lofoten\") or coordinates \"46.48, 30.72\"." } },
  required: ["place"], additionalProperties: false };
const summary = () => { const s = store.get(); return plan(s.system, s.devices); };

class SiteActions {
  static registerActions(actions) {
    actions.register({ name: "get_plan", effect: "read",
      description: "Read the visitor's battery, solar, charging, devices and the day-by-day result worked out by the page's code: daily use, solar in, net per day, days until empty, verdict and the biggest consumer.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }, execute: summary });
    actions.register({ name: "estimate_days", effect: "read",
      description: "Work out, without changing anything, how many days a battery lasts with given solar, weather, charging and devices. Stateless; partner sites may call it. Returns the same fields as get_plan.",
      inputSchema: { type: "object", properties: { system: { type: "object", properties: systemProps }, devices: deviceSchema }, required: ["system", "devices"], additionalProperties: false },
      execute: (a) => plan(a.system, a.devices) });
    actions.register({ name: "typical_loads", effect: "read",
      description: "List typical average watts and hours for common van, boat and cabin devices, and the presets. Use when the visitor names a device without watts, and say the value is typical.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({ typical: TYPICAL, presets: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.label])), weather: WEATHER }) });
    actions.register({ name: "sun_forecast", effect: "read",
      description: `Look up the next 7 days of peak sun hours for a place from Open-Meteo (live data, no key). Changes nothing; partner sites may call it. Only the place name and a position rounded to 0.1 degree are sent. ${ATTRIBUTION}.`,
      inputSchema: placeSchema, execute: async (a) => ({ ...(await fetchSun(a.place)), attribution: ATTRIBUTION }) });
    actions.register({ name: "use_sun_forecast", effect: "write",
      description: "Fetch the 7-day sun forecast for the visitor's place from Open-Meteo and use it on this page instead of the rough weather choice. Then explain the day-by-day result.",
      inputSchema: placeSchema,
      execute: writeAsync("use_sun_forecast", async (a) => { const sun = await fetchSun(a.place); store.setSystem({ weather: "forecast", sun }, "assistant"); }) });
    actions.register({ name: "set_system", effect: "write",
      description: "Change the visitor's battery, charge, solar, weather or daily charging on this page. Give only the fields to change.",
      inputSchema: { type: "object", properties: systemProps, additionalProperties: false },
      execute: write(function set_system(a) { store.setSystem(a, "assistant"); }) });
    actions.register({ name: "set_devices", effect: "write",
      description: "Replace the visitor's device list on this page. Send the whole list, with average watts and hours per day for each.",
      inputSchema: { type: "object", properties: { devices: deviceSchema }, required: ["devices"], additionalProperties: false },
      execute: write(function set_devices(a) { store.setDevices(a.devices, "assistant"); }) });
    actions.register({ name: "use_preset", effect: "write",
      description: "Load a starting setup on this page: van (camper van), boat (sailboat at anchor) or cabin (off-grid cabin).",
      inputSchema: { type: "object", properties: { preset: { type: "string", enum: Object.keys(PRESETS) } }, required: ["preset"], additionalProperties: false },
      execute: write(function use_preset(a) { store.usePreset(a.preset, "assistant"); }) });
  }
}
export const registerActions = SiteActions.registerActions;
