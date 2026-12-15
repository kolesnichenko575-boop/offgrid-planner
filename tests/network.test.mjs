// Runs the real runtime with a scripted model: no LLM provider is called.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "./scripted_model.mjs";
import { registerActions } from "../site-actions.js";

const NETWORK = "offgrid_planner", BASE = "http://localhost:8081";
const config = JSON.parse(await readFile(new URL(`../${NETWORK}.network.json`, import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const network = new AgentNetwork(config, NETWORK);
const registry = new ActionRegistry();
await registerActions({ register: registry.register.bind(registry, { base: BASE, network: NETWORK }) });

test("network is valid; peers are only Svitlo Planner and Power Corner", () => {
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.deepEqual(manifest.allowed_peers, ["https://kolesnichenko575-boop.github.io", "https://power-corner.mddatatools.com"]);
  assert.equal(manifest.peer_policy.mode, "closed");
});

test("assistant sets the solar through a site action, and the plan changes", async () => {
  const model = new ScriptedModel([
    { tool: "website_get_plan", arguments: {} },
    { tool: "website_set_system", arguments: { solarW: 600 } },
    { text: "Done." }]);
  const ctx = { network, manifest, actions: registry, baseOrigin: BASE, displayOrigin: "localhost:8081", trace: new TraceBus(), isTop: true,
    frontMan: network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: async () => true };
  const r = await runAgent(ctx, ctx.frontMan, "I have 600 W of panels", null, []);
  assert.match(JSON.stringify(r), /Done/);
  const { store } = await import("../js/store.js");
  assert.equal(store.get().system.solarW, 600);
});
