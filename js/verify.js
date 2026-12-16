// Partner answers are checked by code, not taken on trust. When a partner site answers,
// this reads the runtime's own trace of that call (the tools the partner's agent ran,
// their inputs and results) and checks the answer's numbers against them:
//  - a calculator we know (Svitlo Planner's estimate_outage) is worked out again here,
//    from the inputs, with the formula that site publishes;
//  - every other number with a unit (h, Wh, kWh, W, %, days) must appear in the
//    partner's tool inputs or results, or in our own question.
// The result is shown beside the answer: checked, does not match, or not checked.
// Same file on Svitlo Planner, Power Corner and Off-Grid Planner.

/** Published calculators of partner sites, worked out again from the call's inputs. */
export const RECHECK = {
  // Svitlo Planner: capacity × (charge − reserve) × 90 % inverter efficiency ÷ load.
  website_estimate_outage(a) {
    const cap = Number(a?.capacityWh), load = Number(a?.loadW);
    if (!(cap > 0 && load > 0)) return null;
    const soc = Number(a?.socPercent ?? 100), min = Number(a?.minSocPercent ?? 10);
    return { value: Math.round(Math.max(0, cap * (soc - min) / 100 * 0.9 / load) * 10) / 10, unit: "h",
      inputs: `${cap} Wh, ${load} W`, known: [soc, min, 90] }; // the formula's own assumptions may be quoted
  },
};

const UNIT = String.raw`(kwh|kw|wh|w|h|hours?|hrs?|days?|%)`;
const NUM_UNIT = new RegExp(String.raw`(-?\d+(?:[.,]\d+)?)\s*${UNIT}(?![a-z])`, "gi");
const normUnit = (u) => { u = u.toLowerCase(); return u.startsWith("hour") || u.startsWith("hr") ? "h" : u.startsWith("day") ? "day" : u; };

/** Numbers with a unit in a text: [{value, unit, text}]. kWh becomes Wh, kW becomes W. */
export function numbersWithUnits(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(NUM_UNIT)) {
    let value = Number(m[1].replace(",", ".")), unit = normUnit(m[2]);
    if (unit === "kwh") { value *= 1000; unit = "wh"; }
    if (unit === "kw") { value *= 1000; unit = "w"; }
    out.push({ value, unit, text: m[0] });
  }
  return out;
}

/** The unit a JSON field holds, from its name: capacityWh, loadW, runtimeHours, socPercent, autonomyDays. */
export function unitOfKey(key) {
  const k = String(key);
  if (/wh$/i.test(k) || /WhPer/.test(k)) return "wh";
  if (/W$/.test(k) || /watts?$/i.test(k)) return "w";
  if (/hours?$/i.test(k) || /Hrs?$/.test(k)) return "h";
  if (/(percent|pct)$/i.test(k)) return "%";
  if (/days?$/i.test(k)) return "day";
  return null;
}
/** Numbers in JSON-ish text with the unit of their field: [{value, unit}]. */
function fieldNumbers(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(/"([A-Za-z_]\w*)"\s*:\s*(-?\d+(?:\.\d+)?)/g)) {
    const unit = unitOfKey(m[1]);
    if (unit) out.push({ value: Number(m[2]), unit });
  }
  return out;
}
/** Same number, allowing the rounding people and models do (6.4 h → "about 6 h" or "6.5 h"). */
function close(claimed, actual) {
  const d = Math.abs(claimed - actual);
  if (d <= Math.max(0.051, Math.abs(actual) * 0.01)) return true;
  const roundedTo = Number.isInteger(claimed) ? 1 : Number.isInteger(claimed * 2) ? 0.5 : 0.1;
  return d <= roundedTo / 2 + 1e-9 || (Math.abs(actual) >= 100 && d <= Math.abs(actual) * 0.02);
}

/**
 * Check one partner answer against the tools its agent ran.
 * tools: [{tool, args, resultPreview, status}]; request: our question's text.
 * A number with a unit counts as traced when the same unit and value is in our
 * question, a tool's inputs or results, or the recheck formula's assumptions. A
 * calculator's result (the hours) is compared with the nearest recheck; only a number
 * found nowhere and far from every recheck is "does not match".
 */
export function checkAnswer(answer, tools, request = "") {
  const claimed = numbersWithUnits(answer).filter((n) => !(n.unit === "%" && n.value === 0));
  const rechecks = [];
  for (const t of tools) {
    const f = RECHECK[t.tool];
    const r = f && f(t.args);
    if (r) rechecks.push({ ...r, tool: t.tool });
  }
  const known = [
    ...numbersWithUnits(request),
    ...tools.flatMap((t) => [...fieldNumbers(JSON.stringify(t.args ?? {})), ...fieldNumbers(t.resultPreview)]),
    ...rechecks.flatMap((r) => [{ value: r.value, unit: r.unit }, ...(r.known ?? []).map((value) => ({ value, unit: "%" }))]),
  ];
  const matched = [], mismatched = [], untraced = [];
  for (const n of claimed) {
    if (known.some((k) => k.unit === n.unit && close(n.value, k.value))) { matched.push(n); continue; }
    const same = rechecks.filter((r) => r.unit === n.unit);
    if (same.length) {
      const nearest = same.reduce((a, b) => (Math.abs(b.value - n.value) < Math.abs(a.value - n.value) ? b : a));
      mismatched.push({ ...n, expected: nearest.value, inputs: nearest.inputs });
      continue;
    }
    untraced.push(n);
  }
  const status = mismatched.length ? "mismatch" : !claimed.length || !tools.length ? "unchecked" : untraced.length ? "partly" : "checked";
  return { status, matched, mismatched, untraced, rechecked: rechecks.length > 0, toolsRun: tools.map((t) => t.tool) };
}

/** One line a visitor can read. */
export function describe(v, partner) {
  if (v.status === "mismatch") {
    const m = v.mismatched[0];
    return `✗ Does not match: ${partner} said ${m.text}, but its published calculator gives ${m.expected} ${m.unit} for ${m.inputs}. Treat that number with care.`;
  }
  if (v.status === "unchecked") return v.toolsRun.length
    ? `• Not checked by code: ${partner}'s answer has no number to check.`
    : `• Not checked by code: ${partner} answered without running any of its tools.`;
  const how = v.rechecked ? "worked out again here with its published formula" : "found in the tool results it ran";
  if (v.status === "partly") return `◐ Partly checked: ${v.matched.length} of ${v.matched.length + v.untraced.length} numbers from ${partner} ${how}; not found: ${v.untraced.map((n) => n.text).join(", ")}.`;
  return `✓ Checked by code: ${v.matched.map((n) => n.text).join(", ")} from ${partner} ${v.rechecked ? "matches" : "match"} ${v.rechecked ? "its calculator, " : ""}${how}.`;
}

/** Walk up a span's parents to see whether it ran inside the given remote call. */
function inside(spans, span, rootId) {
  for (let s = span, n = 0; s && n < 50; s = spans.get(s.parent), n++) if (s.parent === rootId) return true;
  return false;
}

/**
 * Watch an engine's trace and call onVerdict({peerOrigin, brand, verdict, text}) after
 * each partner call. Returns a function that stops watching.
 */
export function watchPartnerAnswers(engine, onVerdict) {
  const trace = engine?.trace;
  if (!trace?.addEventListener) return () => {};
  const listener = (e) => {
    const ev = e.detail;
    if (ev.phase !== "end" || ev.kind !== "remote_call" || ev.status !== "ok") return;
    const tools = [...trace.spans.values()].filter((s) => s.kind === "tool" && inside(trace.spans, s, ev.id))
      .map((s) => ({ tool: s.tool, args: s.args, resultPreview: s.resultPreview, status: s.status }));
    const request = ev.requestPayload?.user_message?.text ?? "";
    const verdict = checkAnswer(ev.responsePreview ?? "", tools, request);
    const partner = ev.brand || ev.peerOrigin;
    onVerdict({ peerOrigin: ev.peerOrigin, brand: partner, verdict, text: describe(verdict, partner) });
  };
  trace.addEventListener("event", listener);
  return () => trace.removeEventListener("event", listener);
}

/** Default display: a line in the chat, and on the newest "Sent to other sites" entry. */
export function showVerdict({ verdict, text }) {
  const doc = globalThis.document;
  if (!doc) return;
  const line = doc.createElement("div");
  line.className = `ns-verify ns-verify-${verdict.status}`;
  line.setAttribute("role", "status");
  line.textContent = text;
  doc.querySelector("#ns-msgs")?.append(line);
  const last = doc.querySelector("#sent-log li:last-child");
  if (last) { const s = doc.createElement("span"); s.className = "verify"; s.textContent = ` · ${text}`; last.append(s); }
}
