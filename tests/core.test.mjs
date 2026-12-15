import test from "node:test";
import assert from "node:assert/strict";
import { plan, PRESETS, ahToWh, cleanSystem } from "../js/core.js";

test("200 Ah 12.8 V = 2560 Wh", () => assert.equal(ahToWh(200, 12.8), 2560));
test("van preset: daily use, solar and net are worked out from the inputs", () => {
  const p = plan(PRESETS.van.system, PRESETS.van.devices);
  // devices: 18*24 + 30*6 + 10*5 + 10*3 + 60*4 = 932 Wh; /0.9 = 1035.6
  assert.equal(p.useWhPerDay, 1036);
  assert.equal(p.solarWhPerDay, 900); // 400 W x 3 h x 0.75
  assert.equal(p.netWhPerDay, -136);
  assert.equal(p.usableWh, 2304);
  assert.equal(p.autonomyDays, 17); // 2304 / 135.6
  assert.equal(p.sustainable, false);
});
test("sunny weather makes the same van sustainable", () => {
  const p = plan({ ...PRESETS.van.system, weather: "sunny" }, PRESETS.van.devices);
  assert.equal(p.sustainable, true);
  assert.equal(p.autonomyDays, null);
  assert.equal(p.days[6].endPct, 100);
});
test("AGM counts only half its capacity", () => {
  assert.equal(plan(PRESETS.boat.system, PRESETS.boat.devices).usableWh, 2400);
});
test("no sun: days on battery alone", () => {
  const p = plan({ capacityWh: 1000, chemistry: "lifepo4", solarW: 0 }, [{ name: "x", watts: 45, hours: 10 }]);
  assert.equal(p.noSunDays, 1.8); // 900 / 500
  assert.equal(p.emptyDay, 2);
});
test("nonsense is clamped", () => {
  assert.deepEqual(cleanSystem({ capacityWh: -5, chemistry: "x", socPct: 300, weather: "?" }),
    { capacityWh: 0, chemistry: "lifepo4", socPct: 100, solarW: 0, weather: "mixed", chargeWhPerDay: 0 });
});
