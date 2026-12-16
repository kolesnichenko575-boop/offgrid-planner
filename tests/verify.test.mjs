import test from "node:test";
import assert from "node:assert/strict";
import { checkAnswer, describe, numbersWithUnits, watchPartnerAnswers } from "../js/verify.js";
import { TraceBus } from "../runtime/trace.js";

const tool = { tool: "website_estimate_outage", args: { capacityWh: 1024, loadW: 130 }, resultPreview: '{"action":"estimate_outage","status":"succeeded","result":{"ok":true,"usableWh":829,"runtimeHours":6.4}}' };

test("units are read, kWh becomes Wh", () => {
  assert.deepEqual(numbersWithUnits("2.3 kWh at 45 W runs 6,4 hours").map((n) => [n.value, n.unit]), [[2300, "wh"], [45, "w"], [6.4, "h"]]);
});
test("a right answer is checked by code, with Svitlo's formula worked out again", () => {
  const v = checkAnswer("1024 Wh at 130 W runs about 6.4 h (inverter efficiency 90 %, stops at the 10 % reserve). That covers a 4-hour outage.", [tool], "How long does 1024 Wh run 130 W? Outage 4 h.");
  assert.equal(v.status, "checked");
  assert.equal(v.rechecked, true);
  assert.match(describe(v, "Svitlo Planner"), /^✓ Checked by code/);
});
test("a made-up runtime is caught", () => {
  const v = checkAnswer("1024 Wh at 130 W runs about 9 h.", [tool]);
  assert.equal(v.status, "mismatch");
  assert.match(describe(v, "Svitlo Planner"), /gives 6\.4 h for 1024 Wh, 130 W/);
});
test("no tools run: not checked", () => {
  assert.equal(checkAnswer("It lasts 6 h.", []).status, "unchecked");
});
test("a number not in any tool result is flagged", () => {
  const v = checkAnswer("The Power Corner 1000 has 1024 Wh and 1800 W max output.", [{ tool: "website_get_catalog", args: {}, resultPreview: '{"products":[{"name":"Power Corner 1000","capacityWh":1024,"maxOutputW":1000}]}' }]);
  assert.equal(v.status, "partly");
  assert.equal(v.untraced[0].value, 1800);
});
test("the trace of a real remote call is read", () => {
  const trace = new TraceBus();
  const got = [];
  watchPartnerAnswers({ trace }, (x) => got.push(x));
  const call = trace.start("remote_call", { peerOrigin: "kolesnichenko575-boop.github.io", brand: "Svitlo Planner", requestPayload: { user_message: { text: "How long does 1024 Wh run 130 W?" } } });
  const agent = trace.start("agent", { parent: call });
  const t = trace.start("tool", { parent: agent, tool: tool.tool, args: tool.args });
  trace.end(t, { resultPreview: tool.resultPreview });
  trace.end(agent, {});
  trace.end(call, { responsePreview: "1024 Wh at 130 W runs about 6.4 h." });
  assert.equal(got.length, 1);
  assert.equal(got[0].verdict.status, "checked");
});

// Edge cases found in an independent review (16 Dec).
test("the outage length from our own question is not a mismatch", () => {
  const v = checkAnswer("It runs about 6.4 h, so your 4 h outage is covered.", [tool], "How long does 1024 Wh run 130 W? Outage 4 h.");
  assert.equal(v.status, "checked");
});
test("a rounded runtime is accepted; a wrong one is not", () => {
  assert.equal(checkAnswer("About 6 h.", [tool]).status, "checked");
  assert.equal(checkAnswer("About 6.5 hours.", [tool]).status, "checked");
  assert.equal(checkAnswer("About 7 h.", [tool]).status, "mismatch");
});
test("two calculations in one answer are each compared with their own", () => {
  const t2 = { tool: "website_estimate_outage", args: { capacityWh: 1024, loadW: 65 }, resultPreview: "" };
  assert.equal(checkAnswer("At 130 W it runs 6.4 h; at 65 W, 12.8 h.", [tool, t2]).status, "checked");
});
test("watts are not confused with watt-hours, and kW is read", () => {
  const cat = { tool: "website_get_catalog", args: {}, resultPreview: '{"products":[{"capacityWh":1024,"maxOutputW":1800}]}' };
  assert.equal(checkAnswer("It gives up to 1024 W.", [cat]).status, "partly");
  assert.equal(checkAnswer("It gives up to 1.8 kW from 1024 Wh.", [cat]).status, "checked");
});
