import test from "node:test";
import assert from "node:assert/strict";
import { registerActions } from "../site-actions.js";
const acts = {}; registerActions({ register: (a) => { acts[a.name] = a; } });
test("eight actions, four read and four write", () => {
  assert.deepEqual(Object.keys(acts).sort(), ["estimate_days", "get_plan", "set_devices", "set_system", "sun_forecast", "typical_loads", "use_preset", "use_sun_forecast"]);
  assert.equal(Object.values(acts).filter((a) => a.effect === "read").length, 4);
});
test("set_system changes the plan; estimate_days changes nothing", () => {
  const before = acts.get_plan.execute();
  const est = acts.estimate_days.execute({ system: { capacityWh: 1000, solarW: 0 }, devices: [{ name: "x", watts: 50, hours: 9 }] });
  assert.equal(est.noSunDays, 1.8);
  assert.deepEqual(acts.get_plan.execute(), before);
  const after = acts.set_system.execute({ solarW: 800 });
  assert.equal(after.system.solarW, 800);
});
