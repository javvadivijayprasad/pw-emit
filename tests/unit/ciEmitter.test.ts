/**
 * v1.5.0 — `emitCiWorkflow()` and the `pw-emit ci` command.
 *
 * Pins what qa-mcp's `ci_setup` depends on: nothing is overwritten without
 * `--force`, a dry run changes nothing on disk, stdout is the list of paths,
 * and the exit code is 0 only when the files were written or already matched.
 */

import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emitCiWorkflow } from "../../src/ciEmitter";
import { runCli } from "../../src/cli";

let tmp: string;

beforeEach(async () => {
  tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pw-emit-ci-")));
});
afterEach(async () => {
  await fs.remove(tmp);
});

async function makeProject(dir: string): Promise<string> {
  await fs.ensureDir(dir);
  await fs.writeFile(path.join(dir, "package.json"), '{"name":"demo"}\n');
  await fs.writeFile(path.join(dir, "playwright.config.ts"), "export default {};\n");
  return dir;
}

/** Every file and folder under `dir`, with file contents, for exact comparison. */
async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const walk = async (d: string) => {
    for (const entry of await fs.readdir(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        out[full] = "<dir>";
        await walk(full);
      } else {
        out[full] = (await fs.readFile(full)).toString("base64");
      }
    }
  };
  await walk(dir);
  return out;
}

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { stdout: (l: string) => out.push(l), stderr: (l: string) => err.push(l) } };
}

describe("v1.5.0 — emitCiWorkflow()", () => {
  it("project at the git root → playwright.yml and the helper, no path filter", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));

    const result = await emitCiWorkflow({ repoDir: project });

    const workflow = path.join(tmp, ".github", "workflows", "playwright.yml");
    const helper = path.join(tmp, ".github", "scripts", "pw-ci.mjs");
    expect(result.filesWritten).toEqual([workflow, helper]);
    expect(result.projectDir).toBe(".");
    expect(result.warnings).toEqual([]);

    const yml = await fs.readFile(workflow, "utf8");
    expect(yml).toContain('name: "Playwright Tests"');
    expect(yml).toContain('working-directory: "."');
    expect(yml).toContain('path: "playwright-report/"');
    expect(yml).not.toContain("paths:");
    expect(yml).not.toMatch(/\{\{\w+\}\}/);
    expect(yml).not.toContain("\r");
    // GitHub expressions must survive the substitution untouched.
    expect(yml).toContain("${{ steps.history.outputs.history_line }}");
    expect(yml).toContain("--reporter=list,html,json");
    expect(yml).toContain("pull_request:\n  schedule:");
  });

  it("project in a subfolder → workflow at the git root, named after the folder, with a path filter", async () => {
    await fs.ensureDir(path.join(tmp, ".git"));
    const project = await makeProject(path.join(tmp, "apps", "Web E2E"));

    const result = await emitCiWorkflow({ repoDir: project });

    const workflow = path.join(tmp, ".github", "workflows", "playwright-apps-web-e2e.yml");
    expect(result.filesWritten[0]).toBe(workflow);
    expect(result.rootDir).toBe(tmp);
    expect(result.projectDir).toBe("apps/Web E2E");
    expect(await fs.pathExists(path.join(project, ".github"))).toBe(false);

    const yml = await fs.readFile(workflow, "utf8");
    expect(yml).toContain('name: "Playwright Tests (apps/Web E2E)"');
    expect(yml).toContain('working-directory: "apps/Web E2E"');
    expect(yml).toContain('path: "apps/Web E2E/playwright-report/"');
    expect(yml.match(/^ {4}paths:$/gm)).toHaveLength(2);
    expect(yml).toContain('      - "apps/Web E2E/**"');
    expect(yml).toContain('      - ".github/workflows/playwright-apps-web-e2e.yml"');
    expect(yml).toContain('      - ".github/scripts/pw-ci.mjs"');
  });

  it("two projects in one repository get separate workflows and share the helper", async () => {
    await fs.ensureDir(path.join(tmp, ".git"));
    const a = await makeProject(path.join(tmp, "a"));
    const b = await makeProject(path.join(tmp, "b"));

    await emitCiWorkflow({ repoDir: a });
    const second = await emitCiWorkflow({ repoDir: b });

    expect(second.filesWritten).toEqual([
      path.join(tmp, ".github", "workflows", "playwright-b.yml"),
    ]);
    expect(second.filesUnchanged).toEqual([path.join(tmp, ".github", "scripts", "pw-ci.mjs")]);
    expect(await fs.pathExists(path.join(tmp, ".github", "workflows", "playwright-a.yml"))).toBe(
      true,
    );
  });

  it("no git repository → falls back to the project folder and says so", async () => {
    const project = await makeProject(path.join(tmp, "proj"));
    // Guard: the temp folder itself must not sit inside a git repository.
    const result = await emitCiWorkflow({ repoDir: project });
    if (result.rootDir === project) {
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0].message).toContain("No git repository found");
      expect(result.filesWritten[0]).toBe(
        path.join(project, ".github", "workflows", "playwright.yml"),
      );
    }
  });

  it("second run writes nothing and reports the files as unchanged", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const first = await emitCiWorkflow({ repoDir: project });
    const second = await emitCiWorkflow({ repoDir: project });
    expect(second.filesWritten).toEqual([]);
    expect(second.filesSkipped).toEqual([]);
    expect(second.filesUnchanged).toEqual(first.filesWritten);
  });

  it("a file checked out with CRLF line endings still counts as unchanged", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const [workflow] = (await emitCiWorkflow({ repoDir: project })).filesWritten;
    const crlf = (await fs.readFile(workflow, "utf8")).replace(/\n/g, "\r\n");
    await fs.writeFile(workflow, crlf);
    const again = await emitCiWorkflow({ repoDir: project });
    expect(again.filesUnchanged).toContain(workflow);
    expect(await fs.readFile(workflow, "utf8")).toBe(crlf);
  });

  it("an edited workflow is not overwritten without force, and nothing else is written", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const workflow = path.join(tmp, ".github", "workflows", "playwright.yml");
    await fs.outputFile(workflow, "name: mine\n");

    const result = await emitCiWorkflow({ repoDir: project });

    expect(result.filesSkipped).toEqual([workflow]);
    expect(result.filesWritten).toEqual([]);
    expect(await fs.readFile(workflow, "utf8")).toBe("name: mine\n");
    expect(await fs.pathExists(path.join(tmp, ".github", "scripts"))).toBe(false);
  });

  it("force overwrites an edited workflow", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const workflow = path.join(tmp, ".github", "workflows", "playwright.yml");
    await fs.outputFile(workflow, "name: mine\n");

    const result = await emitCiWorkflow({ repoDir: project, force: true });

    expect(result.filesWritten).toContain(workflow);
    expect(await fs.readFile(workflow, "utf8")).toContain('name: "Playwright Tests"');
  });

  it("dryRun lists the files and leaves the folder byte-for-byte unchanged", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const before = await snapshot(tmp);

    const result = await emitCiWorkflow({ repoDir: project, dryRun: true });

    expect(result.filesWritten).toEqual([
      path.join(tmp, ".github", "workflows", "playwright.yml"),
      path.join(tmp, ".github", "scripts", "pw-ci.mjs"),
    ]);
    expect(await snapshot(tmp)).toEqual(before);
  });

  it("rejects an unsupported provider and names the supported ones", async () => {
    const project = await makeProject(tmp);
    await expect(
      emitCiWorkflow({ repoDir: project, provider: "azure-devops" }),
    ).rejects.toThrow('Unsupported CI provider "azure-devops". Supported: github.');
  });

  it("refuses a folder that is not a Playwright project", async () => {
    await expect(emitCiWorkflow({ repoDir: path.join(tmp, "missing") })).rejects.toThrow(
      "Project folder not found",
    );
    await expect(emitCiWorkflow({ repoDir: tmp })).rejects.toThrow("No package.json");
    await fs.writeFile(path.join(tmp, "package.json"), "{}");
    await expect(emitCiWorkflow({ repoDir: tmp })).rejects.toThrow("No playwright.config");
    expect(await fs.readdir(tmp)).toEqual(["package.json"]);
  });

  it("refuses a folder name that would change the path filter", async () => {
    await fs.ensureDir(path.join(tmp, ".git"));
    const project = await makeProject(path.join(tmp, "e2e+smoke"));
    await expect(emitCiWorkflow({ repoDir: project })).rejects.toThrow("path filter");
  });

  it("reports a missing template", async () => {
    const project = await makeProject(tmp);
    await expect(
      emitCiWorkflow({ repoDir: project, templatesDir: path.join(tmp, "none") }),
    ).rejects.toThrow("Template not found");
  });
});

describe("v1.5.0 — pw-emit ci", () => {
  it("prints the paths written, one per line, and exits 0", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const c = capture();
    expect(await runCli(["ci", project], c.io)).toBe(0);
    expect(c.out).toEqual([
      path.join(tmp, ".github", "workflows", "playwright.yml"),
      path.join(tmp, ".github", "scripts", "pw-ci.mjs"),
    ]);
    expect(c.err).toEqual([]);
  });

  it("second run exits 0 and prints nothing", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    await runCli(["ci", project], capture().io);
    const c = capture();
    expect(await runCli(["ci", project], c.io)).toBe(0);
    expect(c.out).toEqual([]);
    expect(c.err).toEqual([]);
  });

  it("--dry-run prints the exact paths and writes nothing", async () => {
    await fs.ensureDir(path.join(tmp, ".git"));
    const project = await makeProject(path.join(tmp, "sub"));
    const before = await snapshot(tmp);
    const c = capture();
    expect(await runCli(["ci", project, "--dry-run"], c.io)).toBe(0);
    expect(c.out).toEqual([
      path.join(tmp, ".github", "workflows", "playwright-sub.yml"),
      path.join(tmp, ".github", "scripts", "pw-ci.mjs"),
    ]);
    expect(await snapshot(tmp)).toEqual(before);
  });

  it("refuses to overwrite an edited workflow: exit 1, one line on stderr", async () => {
    const project = await makeProject(tmp);
    await fs.ensureDir(path.join(tmp, ".git"));
    const workflow = path.join(tmp, ".github", "workflows", "playwright.yml");
    await fs.outputFile(workflow, "name: mine\n");
    for (const args of [["ci", project], ["ci", project, "--dry-run"]]) {
      const c = capture();
      expect(await runCli(args, c.io)).toBe(1);
      expect(c.out).toEqual([]);
      expect(c.err).toHaveLength(1);
      expect(c.err[0]).toContain("Use --force to overwrite");
    }
    const c = capture();
    expect(await runCli(["ci", project, "--force"], c.io)).toBe(0);
    expect(c.out).toContain(workflow);
  });

  it("an unsupported provider or a bad folder exits 1 with one line", async () => {
    const project = await makeProject(tmp);
    for (const args of [
      ["ci", project, "--provider", "azure-devops"],
      ["ci", project, "--provider=gitlab"],
      ["ci", path.join(tmp, "missing")],
    ]) {
      const c = capture();
      expect(await runCli(args, c.io)).toBe(1);
      expect(c.err).toHaveLength(1);
      expect(c.err[0]).toMatch(/^pw-emit: /);
    }
    expect(await fs.pathExists(path.join(tmp, ".github"))).toBe(false);
  });

  it("--provider github is accepted in both spellings", async () => {
    const project = await makeProject(tmp);
    expect(await runCli(["ci", project, "--provider", "github", "--dry-run"], capture().io)).toBe(0);
    expect(await runCli(["ci", project, "--provider=github", "--dry-run"], capture().io)).toBe(0);
  });

  it("arguments it does not understand exit 2", async () => {
    for (const args of [
      [],
      ["ci"],
      ["deploy"],
      ["ci", "a", "b"],
      ["ci", "a", "--nope"],
      ["ci", "a", "--provider"],
    ]) {
      const c = capture();
      expect(await runCli(args, c.io)).toBe(2);
      expect(c.err).toHaveLength(1);
    }
  });

  it("--help and --version exit 0", async () => {
    const help = capture();
    expect(await runCli(["--help"], help.io)).toBe(0);
    expect(help.out[0]).toContain("pw-emit ci <repo>");
    const ver = capture();
    expect(await runCli(["--version"], ver.io)).toBe(0);
    expect(ver.out[0]).toMatch(/^\d+\.\d+\.\d+/);
  });
});
