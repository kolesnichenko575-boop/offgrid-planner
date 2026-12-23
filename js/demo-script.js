// Off-Grid Planner's keyless demo: read the plan, switch the weather to overcast through
// a real site action (the Undo bar appears), ask Svitlo Planner on its own site (after the
// consent card) about one long night, then answer with the page's own numbers.
import { runDemo as run, SVITLO_PEER, DEMO_NOTE, peerOutcome } from "./demo.js?v=5";
import { plan } from "./core.js";
import { store } from "./store.js";

export const QUESTION = "A cloudy week is coming. How many days will my van battery last, and will it get through a 12-hour night?";

const now = () => { const s = store.get(); return plan(s.system, s.devices); };
const FRONT = {
  when: (tools) => tools.includes("website_set_system"),
  steps: [
    () => ({ tool: "website_get_plan", args: {} }),
    () => ({ tool: "website_set_system", args: { weather: "overcast" } }),
    // Svitlo Planner takes the rated size, the charge and the reserve, and adds the inverter
    // loss itself, so send the devices' own average watts: nothing is counted twice.
    () => { const p = now(), s = p.system;
      const avgW = Math.max(1, Math.round(p.devices.reduce((t, d) => t + d.watts * d.hours, 0) / 24));
      const reserve = Math.round((1 - p.assumptions.usable) * 100);
      return { tool: "svitlo_planner_svitlo_planner", args: { request: `How long does a ${s.capacityWh} Wh battery at ${s.socPct} % run ${avgW} W, keeping a ${reserve} % reserve? Outage 12 h.` } }; },
    ({ results }) => {
      const p = now();
      const o = peerOutcome(results[2]);
      const peer = o.kind === "ok" ? `Svitlo Planner, on its own site, answered about the night: "${o.text}"`
        : o.kind === "declined" ? "You chose not to ask Svitlo Planner, so I skipped the night check."
        : "Svitlo Planner did not answer just now (its site may be offline), so I skipped the night check. The days above are worked out on this page without it.";
      return { text: `I set the weather to overcast (1 sun hour); you can undo it on the page. ${p.verdict} You use about ${p.useWhPerDay} Wh a day and get about ${p.inWhPerDay} Wh, so ${p.netWhPerDay < 0 ? `the battery loses about ${-p.netWhPerDay} Wh a day` : `you gain about ${p.netWhPerDay} Wh a day`}. ${p.biggest ? `The biggest use is the ${p.biggest.name}, ${p.biggest.whPerDay} Wh a day.` : ""}\n\n${peer}\n\n${DEMO_NOTE}` };
    },
  ],
};
export function runDemo(engine) { return run(engine, [FRONT, SVITLO_PEER], QUESTION); }
