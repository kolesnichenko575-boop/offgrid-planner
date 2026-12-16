// Live sun for the visitor's place, from Open-Meteo (free, no key, CORS open).
// Only the place name (to find it) and a position rounded to 0.1° (about 10 km)
// leave the browser. Weather data by Open-Meteo.com, CC BY 4.0.
//
// Peak sun hours = daily shortwave radiation on flat ground in kWh/m²
// (MJ/m² ÷ 3.6). Flat ground is how panels lie on a van, a boat or a flat roof;
// tilted panels get more in winter, so this errs on the safe side.

export const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)";

const round1 = (x) => Math.round(x * 10) / 10;

/** "46.48, 30.72" → {lat, lon}, or null. */
export function parseCoords(text) {
  const m = String(text).trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Open-Meteo daily answer → peak sun hours per day. */
export function sunHoursFrom(json) {
  const d = json?.daily;
  if (!d || !Array.isArray(d.shortwave_radiation_sum)) throw new Error("Open-Meteo sent no daily sun data.");
  const hours = d.shortwave_radiation_sum.map((mj) => (Number.isFinite(mj) ? Math.round(mj / 3.6 * 100) / 100 : null));
  const firstGap = hours.indexOf(null);
  const kept = firstGap === -1 ? hours : hours.slice(0, firstGap);
  if (!kept.length) throw new Error("Open-Meteo has no sun data for this place yet.");
  return { hours: kept, dates: (d.time || []).slice(0, kept.length) };
}

/**
 * Find a place and fetch its 7-day sun. Returns the object core.js keeps as system.sun.
 * fetchImpl is injectable for tests.
 */
export async function fetchSun(placeText, { fetchImpl = globalThis.fetch, days = 7, now = () => new Date() } = {}) {
  const text = String(placeText ?? "").trim().slice(0, 80);
  if (!text) throw new Error("Type a town, or coordinates such as 46.48, 30.72.");
  let place = parseCoords(text);
  let label = place ? `${round1(place.lat)}, ${round1(place.lon)}` : "";
  if (!place) {
    const q = new URLSearchParams({ name: text, count: "1", language: "en", format: "json" });
    const r = await fetchImpl(`${GEOCODE_URL}?${q}`);
    if (!r.ok) throw new Error(`Could not look up the place (Open-Meteo answered ${r.status}).`);
    const hit = (await r.json())?.results?.[0];
    if (!hit) throw new Error(`No place called "${text}" found. Try a bigger town nearby, or coordinates.`);
    place = { lat: hit.latitude, lon: hit.longitude };
    label = [hit.name, hit.country_code].filter(Boolean).join(", ");
  }
  const lat = round1(place.lat), lon = round1(place.lon);
  const q = new URLSearchParams({ latitude: String(lat), longitude: String(lon), daily: "shortwave_radiation_sum",
    timezone: "auto", forecast_days: String(days) });
  const r = await fetchImpl(`${FORECAST_URL}?${q}`);
  if (!r.ok) throw new Error(`Could not get the sun forecast (Open-Meteo answered ${r.status}).`);
  const { hours, dates } = sunHoursFrom(await r.json());
  return { place: label, lat, lon, hours, dates, fetchedAt: now().toISOString(), source: "Open-Meteo" };
}
