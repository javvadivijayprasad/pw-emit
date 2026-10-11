/**
 * v1.4.0 — `emitFixtures()` acceptance.
 *
 * Pins the shape bdd2pw v4.5.0 depends on. The attestqa integration
 * contract dated 2026-10-11 moves the inline `renderPwSelfHealFixtures`
 * out of bdd2pw and into this emitter; byte compatibility with the
 * v4.3.0 bdd2pw emission is the acceptance bar.
 */

import { describe, expect, it } from "vitest";
import { emitFixtures } from "../../src/fixturesEmitter";

describe("v1.4.0 — emitFixtures()", () => {
  it("default (no options) → passthrough: re-exports base test + expect, no healer", () => {
    const out = emitFixtures();
    expect(out.contents).toContain('import { test as base } from "@playwright/test";');
    expect(out.contents).toContain("export const test = base;");
    expect(out.contents).toContain('export { expect } from "@playwright/test";');
    expect(out.contents).not.toContain("@vijaypjavvadi/pw-self-heal");
    expect(out.contents).not.toContain("withSelfHealing");
    expect(out.warnings).toEqual([]);
  });

  it('selfHealing: "hybrid" → wraps base test with withSelfHealing({ mode: "hybrid" })', () => {
    const out = emitFixtures({ selfHealing: "hybrid" });
    expect(out.contents).toContain(
      'import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";',
    );
    expect(out.contents).toContain(
      'export const test = withSelfHealing(base, { mode: "hybrid" });',
    );
    expect(out.contents).toContain('export { expect } from "@playwright/test";');
  });

  it('selfHealing: "heuristic" and "ml" also serialise exactly', () => {
    expect(emitFixtures({ selfHealing: "heuristic" }).contents).toContain(
      'mode: "heuristic"',
    );
    expect(emitFixtures({ selfHealing: "ml" }).contents).toContain(
      'mode: "ml"',
    );
  });

  it("selfHealing: false → explicit passthrough (same shape as no options)", () => {
    const out = emitFixtures({ selfHealing: false });
    expect(out.contents).toContain("export const test = base;");
    expect(out.contents).not.toContain("withSelfHealing");
  });

  it("baseTestModule override redirects the base `test` import", () => {
    const out = emitFixtures({
      selfHealing: "hybrid",
      baseTestModule: "@testforge/playwright-wrapper",
    });
    expect(out.contents).toContain(
      'import { test as base } from "@testforge/playwright-wrapper";',
    );
    expect(out.contents).toContain(
      'export { expect } from "@testforge/playwright-wrapper";',
    );
    expect(out.contents).not.toContain('from "@playwright/test"');
  });

  it("selfHealingPackage override redirects the healer import (stub for tests)", () => {
    const out = emitFixtures({
      selfHealing: "hybrid",
      selfHealingPackage: "./test-stubs/fake-healer",
    });
    expect(out.contents).toContain(
      'import { withSelfHealing } from "./test-stubs/fake-healer";',
    );
  });

  it("imports: [...] prepends extra import lines verbatim", () => {
    const out = emitFixtures({
      selfHealing: "hybrid",
      imports: [
        'import type { TestOptions } from "./shared";',
        'import "@sentry/node";',
      ],
    });
    expect(out.contents).toContain('import type { TestOptions } from "./shared";');
    expect(out.contents).toContain('import "@sentry/node";');
    // Base + healer imports come after extras but still land correctly.
    expect(out.contents).toContain('import { test as base }');
    expect(out.contents).toContain('import { withSelfHealing }');
  });

  it("contents ends with a trailing newline (EmitResult contract)", () => {
    const out = emitFixtures({ selfHealing: "hybrid" });
    expect(out.contents.endsWith("\n")).toBe(true);
  });

  it("byte-stable: calling emitFixtures with the same options twice produces identical output", () => {
    const a = emitFixtures({ selfHealing: "hybrid" });
    const b = emitFixtures({ selfHealing: "hybrid" });
    expect(a.contents).toBe(b.contents);
  });

  it("backwards compat with bdd2pw v4.3.0 — contents include the exact three lines bdd2pw used to inline-emit", () => {
    // bdd2pw v4.3.0 produced this exact pair of lines:
    //   import { test as base } from "@playwright/test";
    //   import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";
    //   export const test = withSelfHealing(base, { mode: "hybrid" });
    //   export { expect } from "@playwright/test";
    //
    // v1.4.0 output MUST contain all four so bdd2pw v4.5.0 can swap
    // the inline renderer for a call to emitFixtures() with no change
    // visible to users.
    const out = emitFixtures({ selfHealing: "hybrid" }).contents;
    expect(out).toContain('import { test as base } from "@playwright/test";');
    expect(out).toContain(
      'import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";',
    );
    expect(out).toContain(
      'export const test = withSelfHealing(base, { mode: "hybrid" });',
    );
    expect(out).toContain('export { expect } from "@playwright/test";');
  });
});
