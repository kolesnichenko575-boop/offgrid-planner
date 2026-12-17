import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { RUNTIME_FILES, warmRuntime } from "../js/warm-runtime.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
function graph(start) {
  const seen = new Set(); const stack = [start];
  while (stack.length) {
    const f = stack.pop(); if (seen.has(f)) continue; seen.add(f);
    const src = fs.readFileSync(path.join(root, f), "utf8");
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*["'](\.{1,2}\/[^"']+)["']|(?:^|\n)\s*import\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(f), (m[1] || m[2]).split("?")[0]));
      if (fs.existsSync(path.join(root, p))) stack.push(p);
    }
  }
  return [...seen].sort();
}
test("the warm-up list is the runtime's whole import graph", () => {
  assert.deepEqual(RUNTIME_FILES, graph("runtime/index.js"));
});
test("a file that fails once is fetched again", async () => {
  const calls = {};
  const f = async (url) => { calls[url] = (calls[url] || 0) + 1; if (calls[url] === 1 && url.endsWith("engine.js")) throw new Error("dropped"); return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; };
  assert.deepEqual(await warmRuntime("https://x.test/", { fetchImpl: f }), []);
  assert.equal(calls["https://x.test/runtime/engine.js"], 2);
});
