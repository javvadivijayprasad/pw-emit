/**
 * v1.4.0 — pw-emit smoke test for `emitFixtures()`. Bypasses vitest so
 * it works in environments without rollup native binaries. Run after
 * `npm run build`.
 */

import { emitFixtures } from "../dist/index.js";

let passed = 0;
let failed = 0;
function check(name, cond, actual) {
  if (cond) {
    console.log(`  PASS  ${name}`);
    passed++;
  } else {
    console.log(`  FAIL  ${name}`);
    console.log(`        got: ${JSON.stringify(actual).slice(0, 400)}`);
    failed++;
  }
}

console.log("v1.4.0 — emitFixtures() smoke test\n");

// Default
{
  const out = emitFixtures();
  check(
    "default (no options) → passthrough: base test, no healer",
    out.contents.includes("export const test = base;") &&
      !out.contents.includes("withSelfHealing") &&
      !out.contents.includes("@vijaypjavvadi/pw-self-heal"),
    out.contents.slice(0, 400),
  );
}

// Hybrid healer
{
  const out = emitFixtures({ selfHealing: "hybrid" });
  check(
    "selfHealing: 'hybrid' → wraps base test with withSelfHealing({ mode: 'hybrid' })",
    out.contents.includes(
      'export const test = withSelfHealing(base, { mode: "hybrid" });',
    ) &&
      out.contents.includes(
        'import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";',
      ),
    out.contents.slice(0, 400),
  );
}

// Heuristic + ml
{
  const h = emitFixtures({ selfHealing: "heuristic" }).contents;
  const m = emitFixtures({ selfHealing: "ml" }).contents;
  check(
    "selfHealing: 'heuristic' / 'ml' serialise exactly",
    h.includes('mode: "heuristic"') && m.includes('mode: "ml"'),
    { h: h.slice(0, 200), m: m.slice(0, 200) },
  );
}

// false → passthrough
{
  const out = emitFixtures({ selfHealing: false });
  check(
    "selfHealing: false → passthrough (no healer imports)",
    out.contents.includes("export const test = base;") &&
      !out.contents.includes("withSelfHealing"),
    out.contents.slice(0, 400),
  );
}

// baseTestModule override
{
  const out = emitFixtures({
    selfHealing: "hybrid",
    baseTestModule: "@testforge/playwright-wrapper",
  });
  check(
    "baseTestModule override redirects both import + expect re-export",
    out.contents.includes(
      'import { test as base } from "@testforge/playwright-wrapper";',
    ) &&
      out.contents.includes(
        'export { expect } from "@testforge/playwright-wrapper";',
      ) &&
      !out.contents.includes('from "@playwright/test"'),
    out.contents.slice(0, 400),
  );
}

// selfHealingPackage override
{
  const out = emitFixtures({
    selfHealing: "hybrid",
    selfHealingPackage: "./test-stubs/fake-healer",
  });
  check(
    "selfHealingPackage override redirects the healer import",
    out.contents.includes(
      'import { withSelfHealing } from "./test-stubs/fake-healer";',
    ),
    out.contents.slice(0, 400),
  );
}

// imports prepended
{
  const out = emitFixtures({
    selfHealing: "hybrid",
    imports: [
      'import type { TestOptions } from "./shared";',
      'import "@sentry/node";',
    ],
  });
  check(
    "imports: [...] prepends extra lines verbatim",
    out.contents.includes('import type { TestOptions } from "./shared";') &&
      out.contents.includes('import "@sentry/node";'),
    out.contents.slice(0, 500),
  );
}

// Trailing newline
{
  const out = emitFixtures({ selfHealing: "hybrid" });
  check("contents ends with trailing newline (EmitResult contract)", out.contents.endsWith("\n"), { last: out.contents.slice(-10) });
}

// Byte stability
{
  const a = emitFixtures({ selfHealing: "hybrid" }).contents;
  const b = emitFixtures({ selfHealing: "hybrid" }).contents;
  check("byte-stable: identical options → identical output", a === b, {
    aLen: a.length,
    bLen: b.length,
  });
}

// Backwards compat: bdd2pw v4.3.0 lines present
{
  const out = emitFixtures({ selfHealing: "hybrid" }).contents;
  check(
    "bdd2pw v4.3.0 backwards compat — all four signature lines present",
    out.includes('import { test as base } from "@playwright/test";') &&
      out.includes('import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";') &&
      out.includes('export const test = withSelfHealing(base, { mode: "hybrid" });') &&
      out.includes('export { expect } from "@playwright/test";'),
    out.slice(0, 600),
  );
}

console.log("");
console.log(`Results: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
