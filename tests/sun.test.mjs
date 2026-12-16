import test from "node:test";
import assert from "node:assert/strict";
import { fetchSun, sunHoursFrom, parseCoords } from "../js/sun.js";
import { plan, PRESETS, cleanSystem } from "../js/core.js";

const fakeFetch = (calls) => async (url) => {
  calls.push(url);
  if (url.includes("geocoding")) return { ok: true, json: async () => ({ results: [{ name: "Odesa", country_code: "UA", latitude: 46.47747, longitude: 30.73262 }] }) };
  return { ok: true, json: async () => ({ daily: { time: ["2026-12-16", "2026-12-17", "2026-12-18"], shortwave_radiation_sum: [3.6, 1.8, null] } }) };
};

test("MJ/m² ÷ 3.6 = peak sun hours; stops at the first missing day", () => {
  assert.deepEqual(sunHoursFrom({ daily: { time: ["a", "b", "c"], shortwave_radiation_sum: [7.2, 3.6, null] } }), { hours: [2, 1], dates: ["a", "b"] });
});
test("coordinates are recognised", () => {
  assert.deepEqual(parseCoords("46.48, 30.72"), { lat: 46.48, lon: 30.72 });
  assert.equal(parseCoords("Odesa"), null);
});
test("place name → geocode → forecast at a position rounded to 0.1°", async () => {
  const calls = [];
  const sun = await fetchSun("Odesa", { fetchImpl: fakeFetch(calls), now: () => new Date("2026-12-16T12:00:00Z") });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /latitude=46\.5&longitude=30\.7/);
  assert.match(calls[1], /shortwave_radiation_sum/);
  assert.deepEqual({ place: sun.place, lat: sun.lat, hours: sun.hours }, { place: "Odesa, UA", lat: 46.5, hours: [1, 0.5] });
});
test("coordinates skip the place lookup", async () => {
  const calls = [];
  await fetchSun("60.1, 24.9", { fetchImpl: fakeFetch(calls) });
  assert.equal(calls.length, 1);
});
test("unknown place gives a plain error", async () => {
  await assert.rejects(fetchSun("zzzz", { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /No place called/);
});
test("the plan uses each forecast day's own sun", () => {
  const sun = { place: "Odesa, UA", lat: 46.5, lon: 30.7, hours: [0.5, 0.5, 4, 4, 4, 4, 4], dates: [] };
  const p = plan({ ...PRESETS.van.system, weather: "forecast", sun }, PRESETS.van.devices);
  assert.equal(p.days[0].sunHours, 0.5);
  assert.equal(p.days[2].sunHours, 4);
  // day 1: 400 W x 0.5 h x 0.75 = 150 Wh in, 1036 out → 2304 - 886 = 1418 → 62 %
  assert.equal(p.days[0].endPct, 62);
  assert.equal(p.sunSource.source, "Open-Meteo");
  assert.match(p.verdict, /forecast for Odesa/);
});
test("forecast chosen without data falls back to the rough choice", () => {
  assert.equal(cleanSystem({ weather: "forecast" }).weather, "mixed");
});
test("a short forecast repeats its last day", () => {
  const p = plan({ ...PRESETS.van.system, weather: "forecast", sun: { hours: [5] } }, PRESETS.van.devices);
  assert.equal(p.days[6].sunHours, 5);
  assert.equal(p.sustainable, true);
});

// Edge cases found in an independent review (16 Dec).
test("decimal-comma coordinates, as typed in Ukraine", () => {
  assert.deepEqual(parseCoords("46,48 30,72"), { lat: 46.48, lon: 30.72 });
  assert.deepEqual(parseCoords("46.48 30.72"), { lat: 46.48, lon: 30.72 });
});
test("a slow Open-Meteo gives a plain error instead of waiting forever", async () => {
  const hang = (url, opts) => new Promise((_, reject) => opts?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  await assert.rejects(fetchSun("46.5, 30.7", { fetchImpl: hang, timeoutMs: 50 }), /did not answer in 0\.05 s/);
});
test("a bad day in the middle keeps the dates in step; no coordinates stay empty", () => {
  const s = cleanSystem({ weather: "forecast", sun: { hours: [1, 2, "x", 4], dates: ["d1", "d2", "d3", "d4"] } }).sun;
  assert.deepEqual(s.hours, [1, 2]);
  assert.deepEqual(s.dates, ["d1", "d2"]);
  assert.equal(s.lat, null);
});
test("a Cyrillic town name is looked up in Ukrainian", async () => {
  const calls = [];
  const f = async (url) => { calls.push(url); return url.includes("geocoding")
    ? { ok: true, json: async () => (url.includes("language=uk") ? { results: [{ name: "Одеса", country_code: "UA", latitude: 46.49, longitude: 30.74 }] } : {}) }
    : { ok: true, json: async () => ({ daily: { time: ["d"], shortwave_radiation_sum: [3.6] } }) }; };
  const sun = await fetchSun("Одеса", { fetchImpl: f });
  assert.equal(sun.place, "Одеса, UA");
  assert.match(calls[0], /language=uk/);
});
