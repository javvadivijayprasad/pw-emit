# pw-emit — CHANGELOG

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

_Nothing yet._

## [1.5.0] — 2026-12-03

### Added — a CI workflow for any Playwright project

A new command and a matching function write a GitHub Actions workflow
into a Playwright project. It works on any project folder, whichever
tool created it. No existing export or emitted file changes.

```bash
pw-emit ci <project-folder> [--provider github] [--force] [--dry-run]
```

```typescript
import { emitCiWorkflow } from "@vijaypjavvadi/pw-emit";

const result = await emitCiWorkflow({ repoDir: "./my-tests" });
// result.filesWritten, result.filesUnchanged, result.filesSkipped
```

- **Files written:** `.github/workflows/playwright.yml` and the helper
  `.github/scripts/pw-ci.mjs` (no dependencies).
- **The workflow** runs on push, pull request, a daily schedule and
  manual start. It installs dependencies (`npm ci`, or `npm install`
  when there is no lock file), installs only the browsers the config
  uses, runs the tests with the list, HTML and JSON reporters, uploads
  the HTML report, and writes a job summary. The report and summary are
  produced on failing runs too.
- **Results history:** one JSON line per run in `history.jsonl` on a
  `pw-history` branch, created on first run. Every line carries a
  format version (`"v": 1`). Only pushes to the default branch and
  scheduled runs are recorded. A rejected push is retried after a fresh
  fetch, so simultaneous runs do not lose lines.
- **Projects in a subfolder:** the workflow is written at the git root
  with `working-directory` set, is named `playwright-<folder>.yml`, and
  has a `paths` filter for that folder.
- **Safe to run from another program:** no prompts; stdout is the list
  of absolute paths; `--dry-run` writes nothing at all; exit code 0
  only when the files were written or already identical. A file that
  exists with different content is not overwritten without `--force`.
- **`provider`** accepts `"github"`. Other values are rejected with a
  message that lists the supported ones, so more can be added later
  without changing the interface.

### Changed — package description

The description said the package powers both `sel2pw` and `bdd2pw`.
Only `bdd2pw` depends on it; `sel2pw` carries its own templates. The
`package.json` description and the README now say so.

### Not included

`emitProject()` does not write the workflow. Existing callers get the
same files as before.

## [1.4.0] — 2026-10-11

### Added — `emitFixtures()` for consumers of `@vijaypjavvadi/pw-self-heal`

Lifts the `tests/fixtures.ts` renderer that `bdd2pw@4.3.0` had
inlined (as `src/repo/projectScaffolder.ts :: renderPwSelfHealFixtures`)
into pw-emit so every consumer — `bdd2pw`, `sel2pw`, any future
scaffolder — gets the identical healing fixture file for free.

```typescript
import { emitFixtures } from "@vijaypjavvadi/pw-emit";

// Hybrid healer (bdd2pw's default from v4.3+):
const { contents } = emitFixtures({ selfHealing: "hybrid" });
// → import { test as base } from "@playwright/test";
//   import { withSelfHealing } from "@vijaypjavvadi/pw-self-heal";
//   export const test = withSelfHealing(base, { mode: "hybrid" });
//   export { expect } from "@playwright/test";

// Passthrough (no healer wiring):
const { contents } = emitFixtures();
// → import { test as base } from "@playwright/test";
//   export const test = base;
//   export { expect } from "@playwright/test";
```

### New public types

- `EmitFixturesOptions`
  - `selfHealing?: "heuristic" | "ml" | "hybrid" | false` — ranker mode
    (default: `undefined` → passthrough)
  - `baseTestModule?: string` — override `@playwright/test` (default)
  - `selfHealingPackage?: string` — override `@vijaypjavvadi/pw-self-heal`
    (default). For test-harness stubs only.
  - `imports?: string[]` — extra import lines prepended verbatim.

Returns the standard `EmitResult { contents, warnings }` shape so
callers can diff against other emitters' output without special-casing.

### Backwards compatibility

The output when called with `selfHealing: "hybrid"` is byte-identical to
`bdd2pw@4.3.0`'s inline-emitted `tests/fixtures.ts`. `bdd2pw@4.5.0`
will replace its inline renderer with a call to this emitter — zero
visible change for existing users; one less code path in bdd2pw to
maintain.

### Added — tests

- 10-case vitest suite in `tests/unit/fixturesEmitter.test.ts`
  pinning: passthrough default, each ranker mode, module overrides,
  prepended imports, trailing-newline contract, byte stability,
  bdd2pw v4.3.0 line-for-line compatibility.
- 10-case Node.js smoke runner in `scripts/smoke-fixtures-emitter.mjs`.

### No breaking changes

Pure addition of one new named export (`emitFixtures`) and its
options type. All v1.3.x consumers compile and run unchanged.

### Motivation

Per the attestqa integration reply dated 2026-10-11 (bdd2pw repo,
`blog/attestqa-reply-2026-10-11.md`), consolidating every file the
`bdd2pw` scaffolder writes behind the pw-emit public API — so there's
one place for consumers to look when auditing the generated test
project — was ask #4. This landing of `emitFixtures()` closes that
ask; `bdd2pw@4.5.0` will route its fixtures emission through here.

## [1.3.0] — 2026-05-22

### Added (consumed by `@vijaypjavvadi/bdd2pw@3.2.0`)

- `playwright.config.ts.tmpl` ends with a stable `// bdd2pw:config-end`
  marker line followed by guidance comments. Downstream tooling can
  splice additional code after that line without risking a duplicate
  `defineConfig(...)` import or call. Addresses TestForge handoff
  Issue 6.
- `EmitProjectOptions.dependencyStrategy?: "caret" | "exact"`. When set
  to `"exact"`, the emitted `package.json` strips the leading `^` from
  every devDependency version so the consuming project pins to exact
  versions. Default `"caret"` matches existing behavior. Addresses
  TestForge handoff Issue 9.

Both additions are additive and default-off — existing emission paths
are byte-stable across the 1.2 → 1.3 upgrade. SemVer minor.

## [1.2.0] — 2026-05-22

### Added (consumed by `@vijaypjavvadi/bdd2pw@3.1.0`)

- Every emitted `test(...)` / `test.fixme(...)` callback now receives
  `testInfo` as the second argument:
  `test("name", async ({ page }, testInfo) => {...})`.
  Downstream tooling (visual-regression hooks, custom reporters,
  artefact uploads) can now access `testInfo.titlePath`,
  `testInfo.attach()`, `testInfo.testId` without post-processing.
  TypeScript is fine with unused destructured params, so this is
  zero-impact for consumers who don't reference testInfo. Addresses
  TestForge handoff Issue 3.

## [1.1.0] — 2026-05-12

### Added (consumed by `@vijaypjavvadi/bdd2pw@3.0.0`)

- `TestSpecIR.playwrightImports?: string[]` — extra named imports
  merged into the emitted `import { test, expect, ... } from "@playwright/test";`
  line. bdd2pw uses this to surface `type APIResponse` when the
  feature has any API step.
- `TestSpecIR.describeBodyPrelude?: string` — pre-rendered TS lines
  emitted inside `test.describe(...)` before any hooks or tests.
  bdd2pw uses this to declare describe-scoped state for API tests
  (`let apiResponse: APIResponse | null = null;`, etc.).

Both additions are optional. Existing pure-UI emission paths are
byte-stable across the 1.0 → 1.1 upgrade. SemVer minor.

## [1.0.0] — 2026-05-03

First public npm release. Consumed by `@vijaypjavvadi/bdd2pw@1.0.0` from day one;
`sel2pw` migration tracked separately (still on its own internal copy, byte-identical
output verified against the shared emitter).

### Added
- Initial scaffold (configs, CI, tests/, templates/, src/).
- IR types: `PageObjectIR`, `TestSpecIR`, `LocatorChoice`, `PomMethodIR`,
  `TestCaseIR`, `HookIR`, `ReviewItem`, `EmitResult`.
- Naming utilities: `toCamelCase`, `toKebabCase`, `toPascalCase`,
  `pageObjectFileName`, `testFileName`.
- `dedentAndIndent` helper (lifted from sel2pw).
- Locator rendering: `renderLocatorExpr`, `renderFieldDeclaration`,
  `renderFieldAssignment`.
- `emitPageObject(ir, opts?)` — IR → TS class string. Supports optional
  `selfHealingShim` mode.
- `emitTestSpec(ir)` — IR → TS spec file string. Supports `Background:`-style
  `beforeEach` and Scenario-Outline parameterised cases via the consumer's IR.
- `emitProject({ outDir, templatesDir, baseUrl, projectName })` — scaffold a
  Playwright TS project from templates.
- Four bundled templates: `package.json`, `playwright.config.ts`,
  `tsconfig.json`, `gitignore`.
- Snapshot tests covering `emitPageObject` (5 IRs) and `emitTestSpec` (3 IRs).
- Unit tests for naming, indent, locator rendering.
- GitHub Actions CI matrix: Ubuntu/macOS/Windows × Node 18/20/22.
- Tag-triggered release workflow with `npm publish --provenance`.

### Public API contract

Stable named exports, SemVer-committed:

`emitPageObject`, `emitTestSpec`, `emitProject`,
`renderLocatorExpr`, `renderFieldDeclaration`, `renderFieldAssignment`,
`toCamelCase`, `toPascalCase`, `toKebabCase`, `pageObjectFileName`,
`testFileName`, `dedentAndIndent`,
plus the IR types listed above.

Breaking changes to any of these will require a major version bump.
