[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.20450316.svg)](https://doi.org/10.5281/zenodo.20450316)

# @vijaypjavvadi/pw-emit

> Shared emitter library that renders Playwright TypeScript Page Objects, spec files, and project scaffolds from a generic IR.

[![npm version](https://img.shields.io/npm/v/@vijaypjavvadi/pw-emit.svg?logo=npm&color=cb3837)](https://www.npmjs.com/package/@vijaypjavvadi/pw-emit)
[![npm downloads](https://img.shields.io/npm/dm/@vijaypjavvadi/pw-emit.svg?logo=npm)](https://www.npmjs.com/package/@vijaypjavvadi/pw-emit)
[![npm total downloads](https://img.shields.io/npm/dt/@vijaypjavvadi/pw-emit.svg)](https://www.npmjs.com/package/@vijaypjavvadi/pw-emit)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/javvadivijayprasad/pw-emit/blob/main/LICENSE)
[![Node](https://img.shields.io/node/v/@vijaypjavvadi/pw-emit.svg?logo=node.js)](https://nodejs.org/)

Powers [`@vijaypjavvadi/bdd2pw`](https://github.com/javvadivijayprasad/bdd2pw). [`@vijaypjavvadi/sel2pw`](https://github.com/javvadivijayprasad/sel2pw) does not use it yet and carries its own templates; the `pw-emit ci` command below works on the projects either tool generates.

## Why this exists

Both `sel2pw` (Selenium Java → Playwright TS) and `bdd2pw` (Gherkin → Playwright TS) need to emit the same shape of Page Objects, spec files, and project scaffolds. This package is the shared emitter for that, so the two do not drift apart. Today `bdd2pw` is built on it; moving `sel2pw` onto it is not done.

`pw-emit` is the **single source of truth** for what a generated Playwright TS file looks like. It does **not** parse Java, does **not** parse Gherkin — its inputs are clean IRs, and it produces TypeScript strings.

## Install

```bash
npm install @vijaypjavvadi/pw-emit
```

Peer dep: the **target** project (the one being scaffolded) needs `@playwright/test ≥ 1.40` — but `pw-emit` itself doesn't.

## Quick example

```ts
import { emitPageObject, type PageObjectIR } from "@vijaypjavvadi/pw-emit";

const ir: PageObjectIR = {
  className: "LoginPage",
  fields: [
    { api: "getByLabel", args: "'Username'", fieldName: "usernameInput" },
    { api: "getByLabel", args: "'Password'", fieldName: "passwordInput" },
    { api: "getByRole", args: "'button', { name: 'Sign in' }", fieldName: "signInButton" },
  ],
  methods: [
    {
      name: "login",
      params: [{ name: "user", type: "string" }, { name: "pass", type: "string" }],
      body: "await this.usernameInput.fill(user);\nawait this.passwordInput.fill(pass);\nawait this.signInButton.click();",
    },
  ],
};

const result = emitPageObject(ir);
console.log(result.contents);
```

Produces:

```ts
import { Page, Locator, expect } from "@playwright/test";

export class LoginPage {
  readonly page: Page;
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly signInButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.usernameInput = page.getByLabel("Username");
    this.passwordInput = page.getByLabel("Password");
    this.signInButton = page.getByRole("button", { name: "Sign in" });
  }

  async login(user: string, pass: string): Promise<void> {
    await this.usernameInput.fill(user);
    await this.passwordInput.fill(pass);
    await this.signInButton.click();
  }
}
```

## Add a CI workflow to a Playwright project

```bash
npx @vijaypjavvadi/pw-emit ci <project-folder> [--provider github] [--force] [--dry-run]
```

`<project-folder>` is the folder that holds `playwright.config.ts`. It can be any Playwright project, whichever tool created it. The command writes two files:

| File | Purpose |
| --- | --- |
| `.github/workflows/playwright.yml` | The GitHub Actions workflow |
| `.github/scripts/pw-ci.mjs` | A small script the workflow calls. No dependencies. |

### What the workflow does

- Runs on pushes to `main` or `master`, on pull requests, every day at 05:17 UTC, and when started by hand.
- Installs dependencies with `npm ci`, or with `npm install` when the project has no `package-lock.json`.
- Installs only the browsers that `playwright.config.ts` uses. Commented-out projects are ignored. If it cannot tell, it installs all three.
- Runs `npx playwright test --reporter=list,html,json`. The reporters are given on the command line, so a reporter set in the config file is not used in CI.
- Uploads the HTML report as the `playwright-report` artifact, and writes a job summary with passed, failed, flaky, duration and the names of failing tests. Both happen on failing runs too.
- Appends one line per run to `history.jsonl` on a `pw-history` branch (see below).

To point the tests at your application, set a repository variable named `BASE_URL` (Settings → Secrets and variables → Actions → Variables). Without it, the value in `playwright.config.ts` is used.

To choose the browsers yourself, set `PW_BROWSERS` at the top of the workflow file, for example `"chromium firefox"`.

### Projects in a subfolder

GitHub only reads workflows from `.github/workflows` at the root of the repository. When the project folder is inside a larger git repository, the command:

- writes the workflow at the git root, with `working-directory` set to the project folder;
- names it after the folder, for example `playwright-apps-e2e.yml`, so two projects in one repository each get their own workflow;
- adds a `paths` filter so it runs only when that project (or the workflow itself) changes.

The files are therefore written **outside** the folder you pass. Run with `--dry-run` first to see the exact paths. When no git repository is found, the files go in the project folder.

### Results history

Each recorded run adds one JSON line to `history.jsonl` on the `pw-history` branch. The workflow creates the branch on its first run; it holds only that file.

```json
{"v":1,"ts":"2026-12-03T05:17:42.000Z","run_id":"991","run_number":42,"run_attempt":1,"event":"schedule","branch":"main","sha":"abc123","project":".","status":"failed","passed":10,"failed":1,"flaky":1,"skipped":0,"total":12,"duration_ms":83401,"failed_tests":["login.spec.ts › Login › rejects a bad password [chromium]"],"flaky_tests":["..."]}
```

- `v` is the format version. It is in every line and is raised when the fields change.
- `status` is `passed`, `flaky` (passed after a retry), `failed`, or `no-report` (the run stopped before Playwright finished).
- `project` is the project folder, so several projects can share one history file.
- `failed_tests` and `flaky_tests` hold at most 50 names each.

Only pushes to the default branch and scheduled runs are recorded. Pull-request runs are not: they test code that is not merged, and runs from forks cannot push. When two runs finish together, the second fetches the branch again and retries, so no line is lost.

**Limit:** if the repository has branch rules that stop workflows from pushing, add an exception for `pw-history`. Otherwise the "Record run in history" job fails; the test job is not affected.

### Behaviour for scripts and other tools

The command never prompts.

| | |
| --- | --- |
| stdout | The absolute paths written, one per line. Nothing when the files were already identical. |
| `--dry-run` | Prints the paths that would be written and writes nothing, not even a folder. |
| `--force` | Overwrites a file that exists with different content. |
| Exit 0 | The files were written, or were already identical. |
| Exit 1 | It refused or failed. One line on stderr says why. Nothing was written. |
| Exit 2 | The arguments were not understood. |

Without `--force`, a file that exists with different content is never overwritten, and in that case none of the files are written.

## Public API

### Emitters

```ts
emitPageObject(ir: PageObjectIR, opts?: { selfHealingShim?: boolean }): EmitResult;
emitTestSpec(ir: TestSpecIR): EmitResult;
emitProject(opts: {
  outDir: string;
  templatesDir?: string;       // override the built-in templates
  baseUrl?: string;            // injected into playwright.config.ts
  projectName?: string;        // injected into package.json
}): Promise<{ filesWritten: string[]; warnings: ReviewItem[] }>;
emitCiWorkflow(opts: {
  repoDir: string;             // the Playwright project folder
  provider?: string;           // "github" (default); anything else throws
  force?: boolean;             // overwrite files that differ
  dryRun?: boolean;            // write nothing; filesWritten lists what would be written
  templatesDir?: string;
}): Promise<{
  filesWritten: string[];      // absolute paths
  filesUnchanged: string[];    // already identical
  filesSkipped: string[];      // exist with other content; nothing was written
  warnings: ReviewItem[];
  rootDir: string;             // folder the .github directory belongs to
  projectDir: string;          // project folder relative to rootDir, "." at the root
}>;
```

`emitProject` does not write the CI workflow; call `emitCiWorkflow` or run `pw-emit ci`.

### Locator rendering

```ts
renderLocatorExpr(choice: LocatorChoice, pageVar?: string): string;
renderFieldDeclaration(choice: LocatorChoice): string;       // "  readonly foo: Locator;"
renderFieldAssignment(choice: LocatorChoice, pageVar?: string): string;
```

### Naming + indent

```ts
toCamelCase(s: string): string;
toKebabCase(s: string): string;
toPascalCase(s: string): string;
pageObjectFileName(className: string): string;   // "LoginPage" → "login.page.ts"
testFileName(className: string): string;          // "LoginTest" → "login.spec.ts"
dedentAndIndent(body: string, prefix: string): string;
```

### IR types

`PageObjectIR`, `PomMethodIR`, `LocatorChoice`, `TestSpecIR`, `TestCaseIR`, `ReviewItem`, `EmitResult` — all exported from the root.

## Design rule that makes this work

**Method bodies arrive pre-rendered.** `pw-emit` does not transform method bodies — it places them inside a class wrapper, indents them correctly, and worries about imports. Each consumer (`sel2pw`, `bdd2pw`) is responsible for producing valid TS body strings from its own input.

This is the single decision that lets `sel2pw` (which rewrites raw Java method bodies) and `bdd2pw` (which assembles bodies from Gherkin step bindings) share an emitter without one having to know about the other's input format.

## SemVer commitments

- **Patch:** bug fixes, additive warnings, formatting tweaks.
- **Minor:** new exported helpers, new optional input fields (defaulted).
- **Major:** any change to the **emitted file shape** (POM/spec format), required input fields, or removed exports.

## Citation

If you use `@vijaypjavvadi/pw-emit` in academic work, please cite:

> Javvadi, V. P. (2026). *@vijaypjavvadi/pw-emit: Shared Playwright TypeScript Emitter Library* (Version 1.0.1) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.20450316

A machine-readable [`CITATION.cff`](CITATION.cff) file is included in the repository root.

## License


MIT
