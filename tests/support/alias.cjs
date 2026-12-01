// Preloaded by scripts/run-tests.mjs. Maps the `@/` import alias to the compiled sources in
// .test-dist/src, the same mapping tsconfig.json `paths` gives TypeScript and Next.js.
// `server-only` (which throws outside a React Server Components build) resolves to an empty module.
const Module = require("node:module");
const path = require("node:path");

const srcRoot = path.join(__dirname, "..", "..", ".test-dist", "src");
const resolve = Module._resolveFilename;
const serverOnlyStub = path.join(__dirname, "server-only-stub.cjs");

Module._resolveFilename = function (request, ...rest) {
  if (request === "server-only") return serverOnlyStub;
  if (request.startsWith("@/")) request = path.join(srcRoot, request.slice(2));
  return resolve.call(this, request, ...rest);
};
