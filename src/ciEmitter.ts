/**
 * v1.5.0 — write a CI workflow that runs a Playwright project's tests.
 *
 * Works on any Playwright project folder, whichever tool created it. The
 * workflow is fixed text with a few substitutions; no model is called.
 *
 * Files written (GitHub Actions):
 *
 *   <git root>/.github/workflows/playwright.yml          the workflow
 *   <git root>/.github/scripts/pw-ci.mjs                 helper it calls
 *
 * GitHub only reads workflows from `.github/workflows` at the root of the
 * repository. When the project sits in a subfolder of the git repository,
 * the workflow is written at the git root, runs with `working-directory`
 * set to the project folder, is named after that folder
 * (`playwright-<folder>.yml`) so two projects do not overwrite each other,
 * and only runs when files in that folder change. When no git repository is
 * found, the project folder itself is treated as the root.
 *
 * Behaviour:
 *   - A file that already exists with different content is NOT overwritten
 *     unless `force` is set. In that case nothing at all is written and the
 *     file is listed in `filesSkipped`.
 *   - A file that already exists with the same content is listed in
 *     `filesUnchanged`.
 *   - `dryRun` writes nothing, not even directories. `filesWritten` then
 *     lists the files that a real run would write.
 */

import * as fs from "fs-extra";
import * as path from "path";
import type { ReviewItem } from "./types";

export const CI_PROVIDERS = ["github"] as const;
export type CiProvider = (typeof CI_PROVIDERS)[number];

export interface EmitCiWorkflowOptions {
  /** The Playwright project folder (the one holding `playwright.config.*`). */
  repoDir: string;
  /** CI system. Only `"github"` is supported today. Defaults to `"github"`. */
  provider?: string;
  /** Overwrite files that exist with different content. */
  force?: boolean;
  /** Report what would be written without writing anything. */
  dryRun?: boolean;
  /** Override the built-in templates directory. */
  templatesDir?: string;
}

export interface EmitCiWorkflowResult {
  /** Absolute paths written (or, on a dry run, that would be written). */
  filesWritten: string[];
  /** Absolute paths that already had exactly this content. */
  filesUnchanged: string[];
  /** Absolute paths that exist with other content and were left untouched. */
  filesSkipped: string[];
  warnings: ReviewItem[];
  /** Folder the `.github` directory belongs to. */
  rootDir: string;
  /** Project folder relative to `rootDir`, with forward slashes; `"."` at the root. */
  projectDir: string;
}

const DEFAULT_TEMPLATES = path.resolve(__dirname, "..", "templates");

const CONFIG_NAMES = [
  "playwright.config.ts",
  "playwright.config.mts",
  "playwright.config.cts",
  "playwright.config.js",
  "playwright.config.mjs",
  "playwright.config.cjs",
];

/** Characters that would change the meaning of the workflow's path filters. */
const UNSAFE_PATH = /[\r\n*?[\]!\\+]|\$\{\{/;

async function findGitRoot(start: string): Promise<string | null> {
  let dir = start;
  for (;;) {
    if (await fs.pathExists(path.join(dir, ".git"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function normalise(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function slug(projectDir: string): string {
  return (
    projectDir
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "project"
  );
}

export async function emitCiWorkflow(
  opts: EmitCiWorkflowOptions,
): Promise<EmitCiWorkflowResult> {
  const provider = opts.provider ?? "github";
  if (!(CI_PROVIDERS as readonly string[]).includes(provider)) {
    throw new Error(
      `Unsupported CI provider "${provider}". Supported: ${CI_PROVIDERS.join(", ")}.`,
    );
  }

  const projectAbs = path.resolve(opts.repoDir);
  const stat = await fs.stat(projectAbs).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error(`Project folder not found: ${projectAbs}`);
  }
  if (!(await fs.pathExists(path.join(projectAbs, "package.json")))) {
    throw new Error(`No package.json in ${projectAbs}; this is not a Node project folder.`);
  }
  let hasConfig = false;
  for (const name of CONFIG_NAMES) {
    if (await fs.pathExists(path.join(projectAbs, name))) hasConfig = true;
  }
  if (!hasConfig) {
    throw new Error(
      `No playwright.config file in ${projectAbs}; this is not a Playwright project folder.`,
    );
  }

  const warnings: ReviewItem[] = [];
  const gitRoot = await findGitRoot(projectAbs);
  const rootDir = gitRoot ?? projectAbs;
  if (!gitRoot) {
    warnings.push({
      severity: "info",
      message:
        "No git repository found; the workflow was placed in the project folder. GitHub only reads workflows at the root of the repository.",
    });
  }

  const relative = path.relative(rootDir, projectAbs).split(path.sep).join("/");
  const projectDir = relative === "" ? "." : relative;
  if (UNSAFE_PATH.test(projectDir)) {
    throw new Error(
      `The project folder path "${projectDir}" contains characters that cannot be used in a workflow path filter (* ? [ ] ! \\ +).`,
    );
  }

  const inSubfolder = projectDir !== ".";
  const workflowRel = inSubfolder
    ? `.github/workflows/playwright-${slug(projectDir)}.yml`
    : ".github/workflows/playwright.yml";
  const helperRel = ".github/scripts/pw-ci.mjs";

  const templatesDir = path.join(opts.templatesDir ?? DEFAULT_TEMPLATES, "ci", provider);
  const readTemplate = async (name: string): Promise<string> => {
    const file = path.join(templatesDir, name);
    if (!(await fs.pathExists(file))) throw new Error(`Template not found: ${file}`);
    return normalise(await fs.readFile(file, "utf8"));
  };

  // Only run for changes to this project when it shares the repository.
  const pathsFilter = inSubfolder
    ? [
        "    paths:",
        `      - ${JSON.stringify(`${projectDir}/**`)}`,
        `      - ${JSON.stringify(workflowRel)}`,
        `      - ${JSON.stringify(helperRel)}`,
        "",
      ].join("\n")
    : "";

  const workflow = (await readTemplate("playwright.yml.tmpl"))
    .replace(/^\{\{pathsFilter\}\}\n/gm, () => pathsFilter)
    .replace(/\{\{workflowNameYaml\}\}/g, () =>
      JSON.stringify(inSubfolder ? `Playwright Tests (${projectDir})` : "Playwright Tests"),
    )
    .replace(/\{\{projectDirYaml\}\}/g, () => JSON.stringify(projectDir))
    .replace(/\{\{reportPathYaml\}\}/g, () =>
      JSON.stringify(inSubfolder ? `${projectDir}/playwright-report/` : "playwright-report/"),
    );

  const planned = [
    { dest: path.join(rootDir, ...workflowRel.split("/")), content: workflow },
    { dest: path.join(rootDir, ...helperRel.split("/")), content: await readTemplate("pw-ci.mjs") },
  ];

  const toWrite: typeof planned = [];
  const filesUnchanged: string[] = [];
  const filesSkipped: string[] = [];
  for (const file of planned) {
    if (!(await fs.pathExists(file.dest))) {
      toWrite.push(file);
    } else if (normalise(await fs.readFile(file.dest, "utf8")) === file.content) {
      filesUnchanged.push(file.dest);
    } else if (opts.force) {
      toWrite.push(file);
    } else {
      filesSkipped.push(file.dest);
    }
  }

  // All or nothing: never leave a workflow beside a helper it does not match.
  if (filesSkipped.length > 0) {
    return { filesWritten: [], filesUnchanged, filesSkipped, warnings, rootDir, projectDir };
  }

  if (!opts.dryRun) {
    for (const file of toWrite) {
      await fs.ensureDir(path.dirname(file.dest));
      await fs.writeFile(file.dest, file.content, "utf8");
    }
  }

  return {
    filesWritten: toWrite.map((f) => f.dest),
    filesUnchanged,
    filesSkipped,
    warnings,
    rootDir,
    projectDir,
  };
}
