// Fetch the assistant's runtime files before importing them, retrying any that fail.
// A browser remembers a failed module import for the life of the page, so one dropped
// file on a weak connection would break every later try; files fetched here are then
// read from the HTTP cache by the import. The list is the runtime's import graph,
// checked by tests/warm-runtime.test.mjs.
export const RUNTIME_FILES = ["runtime/action-transport.js","runtime/actions.js","runtime/byok.js","runtime/cruse-render.js","runtime/cruse.js","runtime/discovered-actions.js","runtime/engine.js","runtime/enter-key.js","runtime/execution-stream.js","runtime/form-actions.js","runtime/generated/graph.gen.mjs","runtime/generated/validation.gen.mjs","runtime/hocon.js","runtime/in-use-line.js","runtime/index.js","runtime/kernel.js","runtime/llm.js","runtime/mcp.js","runtime/model.js","runtime/openrouter-connect.js","runtime/otari-connect.js","runtime/provider-error.js","runtime/provider-http-error.js","runtime/remote.js","runtime/runner.js","runtime/sandbox.js","runtime/trace.js","runtime/trusted-types.js","runtime/turn-control.js","runtime/turn-status.js","runtime/ui.js","runtime/web-crypto.js"];

export async function warmRuntime(base, { tries = 3, fetchImpl = globalThis.fetch } = {}) {
  const failed = [];
  await Promise.all(RUNTIME_FILES.map(async (file) => {
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetchImpl(new URL(file, base).href, { credentials: "omit" });
        if (r.ok) { await r.arrayBuffer(); return; }
      } catch { /* try again */ }
      await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)));
    }
    failed.push(file);
  }));
  return failed;
}
