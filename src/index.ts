/**
 * Public API for `@vijaypjavvadi/pw-emit`.
 *
 * Stable named exports, SemVer-committed (see README.md).
 */

// Emitters
export { emitPageObject } from "./pageObjectEmitter";
export type { EmitPageObjectOptions } from "./pageObjectEmitter";
export { emitTestSpec } from "./testEmitter";
export { emitProject } from "./projectEmitter";
export type { EmitProjectOptions, EmitProjectResult } from "./projectEmitter";
// v1.4.0 — fixtures.ts emitter. Routes the pw-self-heal wiring that
// bdd2pw previously emitted inline through the shared library so
// every pw-emit consumer gets identical healing fixtures.
export { emitFixtures } from "./fixturesEmitter";
export type { EmitFixturesOptions } from "./fixturesEmitter";
// v1.5.0 — CI workflow emitter. Also reachable as `pw-emit ci <repo>`.
export { emitCiWorkflow, CI_PROVIDERS } from "./ciEmitter";
export type {
  CiProvider,
  EmitCiWorkflowOptions,
  EmitCiWorkflowResult,
} from "./ciEmitter";

// Locator rendering
export {
  renderLocatorExpr,
  renderFieldDeclaration,
  renderFieldAssignment,
} from "./locatorRender";

// Naming
export {
  toCamelCase,
  toPascalCase,
  toKebabCase,
  pageObjectFileName,
  testFileName,
} from "./naming";

// Indent
export { dedentAndIndent } from "./indent";

// Types
export type {
  LocatorChoice,
  PageObjectIR,
  PomMethodIR,
  TestSpecIR,
  TestCaseIR,
  HookIR,
  ReviewItem,
  EmitResult,
} from "./types";
