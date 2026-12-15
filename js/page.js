// Draws the planner and keeps the form, the device table and the result in step.
import { plan, TYPICAL, ahToWh } from "./core.js";
import { store } from "./store.js";

const $ = (s) => document.querySelector(s);
const sys = $("#sys");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const wh = (n) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(Math.abs(n) < 10000 ? 2 : 1)} kWh` : `${n} Wh`);

for (const t of TYPICAL) $("#typical").insertAdjacentHTML("beforeend", `<option>${esc(t.name)}</option>`);

function render(state) {
  const p = plan(state.system, state.devices);
  $("#verdict").textContent = p.verdict;
  $("#verdict").className = p.sustainable ? "good" : p.autonomyDays !== null && p.autonomyDays < 3 ? "bad" : "";
  $("#s-use").textContent = wh(p.useWhPerDay);
  $("#s-in").textContent = wh(p.inWhPerDay);
  $("#s-net").textContent = `${p.netWhPerDay >= 0 ? "+" : "−"}${wh(Math.abs(p.netWhPerDay))}`;
  $("#s-nosun").textContent = p.noSunDays === null ? "–" : `${p.noSunDays} days`;
  $("#bars").innerHTML = p.days.map((d) => `<div class="bar"><i style="height:${d.endPct}%" class="${d.endPct < 20 ? "low" : ""}"></i><b>${d.endPct}%</b><small>Day ${d.day}</small></div>`).join("");
  $("#tip").textContent = p.biggest && !p.sustainable && p.useWhPerDay > 0
    ? `Biggest use: ${p.biggest.name}, ${wh(p.biggest.whPerDay)} a day (${Math.round(p.biggest.whPerDay / p.useWhPerDay * 100)} % of the total).` : "";
  for (const [k, v] of Object.entries(state.system)) if (sys.elements[k] && document.activeElement !== sys.elements[k]) sys.elements[k].value = v;
  $("#example-note").hidden = !state.example;
  if (!$("#devices").contains(document.activeElement)) {
    $("#devices tbody").innerHTML = state.devices.map((d, i) => `<tr data-i="${i}">
<td data-label="Device"><input aria-label="Device name" data-f="name" value="${esc(d.name)}"></td>
<td data-label="Watts"><input aria-label="Watts" data-f="watts" type="number" min="0" step="1" value="${d.watts}"></td>
<td data-label="Hours a day"><input aria-label="Hours a day" data-f="hours" type="number" min="0" max="24" step="0.5" value="${d.hours}"></td>
<td data-label="Wh a day">${Math.round(d.watts * d.hours)}</td>
<td><button type="button" class="rm" aria-label="Remove ${esc(d.name)}">✕</button></td></tr>`).join("");
  } else {
    // Keep the field being typed in; update only the Wh column.
    document.querySelectorAll("#devices tbody tr").forEach((tr, i) => { const d = state.devices[i]; if (d) tr.children[3].textContent = Math.round(d.watts * d.hours); });
  }
}

sys.addEventListener("input", (e) => {
  if (e.target.id === "ah" || e.target.id === "volts") {
    const v = ahToWh($("#ah").value, $("#volts").value);
    if (v > 0) store.setSystem({ capacityWh: v });
    return;
  }
  if (e.target.name) store.setSystem({ [e.target.name]: e.target.value });
});
$("#devices").addEventListener("input", (e) => {
  const tr = e.target.closest("tr"); if (!tr) return;
  const list = store.get().devices; const d = list[Number(tr.dataset.i)]; if (!d) return;
  d[e.target.dataset.f] = e.target.dataset.f === "name" ? e.target.value : Number(e.target.value);
  store.setDevices(list);
});
$("#devices").addEventListener("focusout", () => setTimeout(() => render(store.get()), 0));
$("#devices").addEventListener("click", (e) => {
  if (!e.target.classList.contains("rm")) return;
  const list = store.get().devices; list.splice(Number(e.target.closest("tr").dataset.i), 1);
  e.target.blur(); store.setDevices(list);
});
$("#typical").addEventListener("change", (e) => {
  const t = TYPICAL.find((x) => x.name === e.target.value); e.target.value = "";
  if (t) store.setDevices([...store.get().devices, { ...t }]);
});
$("#add-blank").addEventListener("click", () => store.setDevices([...store.get().devices, { name: "My device", watts: 10, hours: 1 }]));
document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => {
  const before = store.snapshot(); store.usePreset(b.dataset.preset); offer(before, `Loaded the ${b.textContent.toLowerCase()} example.`);
}));

let undoSnap = null;
function offer(before, text) { undoSnap = before; $("#undo-text").textContent = text; $("#undo-bar").hidden = false; }
document.addEventListener("offgrid:undo", (e) => offer(e.detail.before, `The assistant changed your plan (${e.detail.what.replace("_", " ")}).`));
$("#undo-btn").addEventListener("click", () => { if (undoSnap) store.restore(undoSnap); undoSnap = null; $("#undo-bar").hidden = true; });

store.subscribe(render);
render(store.get());
if ("serviceWorker" in navigator && globalThis.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
