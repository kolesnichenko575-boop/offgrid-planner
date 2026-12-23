// Keyless demo for judges and first-time visitors. It replaces only the model's words
// with a short script; everything else is the real runtime: real tool calls, the real
// consent card, the real cross-site call to the partner site and that site's real
// numbers. It switches itself off as soon as the visitor saves their own AI key.
import { LlmClient } from "../runtime/llm.js";

export const DEMO_NOTE = "Demo mode: my words here are a fixed script, so you can see the flow without an AI key. The tool calls, the consent card, the call to the other site and its numbers are real. Add your own key in AI model settings for a free conversation.";

/** Parse "1024 Wh", "130 W", "4 h" out of a partner request. */
/** What a partner call came back with: its answer, a decline on the consent card, or a failure (site down, error, budget). */
export function peerOutcome(x) {
  const r = (typeof x === "string" ? x : JSON.stringify(x ?? "")).trim();
  if (!r || r === '""') return { kind: "failed", text: "" };
  if (/^The user declined/.test(r)) return { kind: "declined", text: "" };
  if (/^(Skipped|Error from)/.test(r)) return { kind: "failed", text: r };
  return { kind: "ok", text: r };
}

export function numbersIn(text) {
  const n = (re) => { const m = String(text).match(re); return m ? Number(m[1]) : undefined; };
  return { wh: n(/(\d+(?:\.\d+)?)\s*Wh/i), w: n(/(\d+(?:\.\d+)?)\s*W\b/), h: n(/(\d+(?:\.\d+)?)\s*h\b/i),
    soc: n(/\bat\s+(\d+(?:\.\d+)?)\s*%/i), reserve: n(/(\d+(?:\.\d+)?)\s*%\s*reserve/i) ?? n(/reserve\D{0,6}(\d+(?:\.\d+)?)\s*%/i) };
}

/** Svitlo Planner's part, when it runs as the partner: its real estimate_outage action. */
export const SVITLO_PEER = {
  when: (tools) => tools.includes("website_estimate_outage") && tools.includes("svitlo_energy_agent"),
  steps: [
    ({ request }) => { const x = numbersIn(request); return { tool: "website_estimate_outage", args: { capacityWh: x.wh, loadW: x.w, ...(x.soc !== undefined ? { socPercent: x.soc } : {}),
      ...(x.reserve !== undefined ? { minSocPercent: x.reserve } : {}), ...(x.h ? { outageHours: x.h } : {}) } }; },
    ({ request, results }) => {
      const x = numbersIn(request), r = results[0] || {};
      if (!r.ok) return { text: `I could not work that out: ${r.reason || "no result"}.` };
      const lasts = r.lastsOutage === undefined ? "" : r.lastsOutage ? ` That covers a ${x.h}-hour outage.` : ` That is not enough for a ${x.h}-hour outage; the most it can carry for ${x.h} h is about ${r.maxLoadForOutageW} W.`;
      return { text: `${x.wh} Wh at ${x.w} W runs about ${r.runtimeHours} h (${r.assumptions}).${lasts}` };
    },
  ],
};

const parse = (s) => { try { const v = JSON.parse(s); return typeof v === "string" && /^\s*[[{]/.test(v) ? parse(v) : v; } catch { return s; } };
/** A website action's receipt carries its result; a partner agent's reply carries text. */
function unwrap(x) {
  if (x && typeof x === "object") {
    if (x.status === "succeeded" && "result" in x) return x.result;
    if (typeof x.text === "string") return x.text;
    if (x.error) return { ok: false, reason: x.error };
  }
  return x;
}

export function turn(messages, tools, scripts) {
  let start = messages.length - 1;
  while (start >= 0 && messages[start].role !== "user") start--;
  const after = messages.slice(start + 1);
  const step = after.filter((m) => m.role === "assistant").length;
  const results = after.filter((m) => m.role === "tool").map((m) => unwrap(parse(typeof m.content === "string" ? m.content : JSON.stringify(m.content))));
  const request = typeof messages[start]?.content === "string" ? messages[start].content : JSON.stringify(messages[start]?.content ?? "");
  const script = scripts.find((s) => s.when(tools));
  const fn = script?.steps[Math.min(step, script.steps.length - 1)];
  const out = fn ? fn({ request, results, step }) : { text: "This demo has no script for that. Add your own AI key for a free conversation." };
  if (out.tool) {
    return { content: "", toolCalls: [{ id: `demo_${step}_${out.tool}`, type: "function", function: { name: out.tool, arguments: JSON.stringify(out.args ?? {}) } }],
      finishReason: "tool_calls", usage: null, model: "scripted-demo" };
  }
  return { content: out.text, toolCalls: [], finishReason: "stop", usage: null, model: "scripted-demo" };
}

let installed = false;
/**
 * Install the demo on the booted engine, put the sample question in the chat and send it.
 * scripts: [{ when(toolNames) -> bool, steps: [(ctx) -> {tool, args} | {text}] }]
 */
export function runDemo(engine, scripts, question) {
  const real = LlmClient.prototype.chat;
  if (!installed) {
    installed = true;
    LlmClient.prototype.chat = async function (opts) {
      const ownKey = engine.byokKey && engine.byokKey !== "demo";
      if (ownKey || !globalThis.__svitloDemo) return real.call(this, opts);
      const names = (opts.tools || []).map((t) => t.function?.name).filter(Boolean);
      const r = turn(opts.messages || [], names, globalThis.__svitloDemo);
      if (r.content) opts.onContentDelta?.(r.content);
      return r;
    };
  }
  globalThis.__svitloDemo = scripts;
  engine.mockLLM = true; // lets the chat send without a key; the key check moves to chat() above
  // The header badge was drawn before the demo started; say what is running now.
  const badge = document.querySelector(".ns-llmbadge.error");
  if (badge) { badge.className = "ns-llmbadge demo"; badge.textContent = "Demo: scripted words, real tools"; badge.title = "Add your own key in AI model settings for a free conversation."; }
  const input = document.querySelector("#ns-input"), send = document.querySelector("#ns-send");
  if (!input || !send) return false;
  input.value = question;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  send.click();
  return true;
}
