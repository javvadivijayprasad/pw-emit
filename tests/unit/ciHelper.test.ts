/**
 * v1.5.0 — the helper script the generated workflow calls
 * (`templates/ci/github/pw-ci.mjs`): browser detection, the job summary and
 * the history line.
 */

import * as fs from "fs";
import * as path from "path";
import { describe, expect, it } from "vitest";
import {
  HISTORY_FORMAT_VERSION,
  detectBrowsers,
  formatDuration,
  historyLine,
  renderSummary,
  stripComments,
  summarize,
} from "../../templates/ci/github/pw-ci.mjs";

const templates = path.resolve(__dirname, "..", "..", "templates");

describe("v1.5.0 — detectBrowsers()", () => {
  it("pw-emit's own config template enables all three", () => {
    const config = fs.readFileSync(path.join(templates, "playwright.config.ts.tmpl"), "utf8");
    expect(detectBrowsers(config)).toEqual(["chromium", "firefox", "webkit"]);
  });

  it("sel2pw's config with commented-out projects installs only what is enabled", () => {
    const config = `
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  use: { baseURL: process.env.BASE_URL },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // { name: 'firefox', use: { ...devices['Desktop Firefox'] } }, // not used by the Selenium suite; to enable, uncomment and run: npx playwright install firefox
    // { name: 'webkit', use: { ...devices['Desktop Safari'] } }, // not used by the Selenium suite
  ],
});`;
    expect(detectBrowsers(config)).toEqual(["chromium"]);
  });

  it("globs and URLs inside strings are not mistaken for comments", () => {
    const config = `
export default {
  testMatch: "**/*.spec.ts",
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "ff", use: { ...devices["Desktop Firefox"] } },
    { name: "setup", testMatch: "**/*.setup.ts" },
  ],
};`;
    expect(stripComments(config)).toBe(config);
    expect(detectBrowsers(config)).toEqual(["firefox"]);
  });

  it("block comments are ignored", () => {
    expect(
      detectBrowsers(`/* devices['Desktop Safari'] */ use: devices['Desktop Chrome']`),
    ).toEqual(["chromium"]);
  });

  it("browserName, mobile devices and branded channels", () => {
    expect(detectBrowsers(`use: { browserName: 'webkit' }`)).toEqual(["webkit"]);
    expect(detectBrowsers(`devices['iPhone 13'], devices["Pixel 5"]`)).toEqual([
      "chromium",
      "webkit",
    ]);
    expect(
      detectBrowsers(`use: { ...devices['Desktop Chrome'], channel: 'msedge' }`),
    ).toEqual(["chromium", "msedge"]);
    expect(detectBrowsers(`use: { channel: "chrome" }`)).toEqual(["chrome"]);
  });

  it("anything it does not understand → all three, so no browser can be missing", () => {
    expect(detectBrowsers(`export default {};`)).toEqual(["chromium", "firefox", "webkit"]);
    expect(detectBrowsers(`devices['Desktop Firefox'], devices['Kindle Fire HDX']`)).toEqual([
      "chromium",
      "firefox",
      "webkit",
    ]);
    expect(detectBrowsers(`use: { channel: 'my-custom-build' }`)).toEqual([
      "chromium",
      "firefox",
      "webkit",
    ]);
  });
});

/** Shaped like the output of Playwright's JSON reporter. */
const report = {
  stats: { duration: 83_400.7 },
  errors: [],
  suites: [
    {
      title: "login.spec.ts",
      specs: [
        { title: "top level", tests: [{ projectName: "chromium", status: "expected" }] },
      ],
      suites: [
        {
          title: "Login",
          specs: [
            {
              title: "rejects a bad password",
              tests: [
                { projectName: "chromium", status: "unexpected" },
                { projectName: "firefox", status: "flaky" },
              ],
            },
            { title: "later", tests: [{ projectName: "chromium", status: "skipped" }] },
          ],
        },
      ],
    },
  ],
};

describe("v1.5.0 — summarize() and renderSummary()", () => {
  it("counts each outcome and names failing and flaky tests", () => {
    expect(summarize(report)).toEqual({
      status: "failed",
      passed: 1,
      failed: 1,
      flaky: 1,
      skipped: 1,
      total: 4,
      errors: 0,
      durationMs: 83_401,
      failedTests: ["login.spec.ts › Login › rejects a bad password [chromium]"],
      flakyTests: ["login.spec.ts › Login › rejects a bad password [firefox]"],
    });
  });

  it("status is flaky when only retries were needed, passed when clean", () => {
    const only = (status: string) => ({
      suites: [{ title: "a.spec.ts", specs: [{ title: "t", tests: [{ status }] }] }],
    });
    expect(summarize(only("flaky")).status).toBe("flaky");
    expect(summarize(only("expected")).status).toBe("passed");
    expect(summarize({ suites: [], errors: [{ message: "No tests found" }] }).status).toBe(
      "failed",
    );
  });

  it("the summary shows the counts, the duration and the failing test names", () => {
    const md = renderSummary(summarize(report));
    expect(md).toContain("## Playwright results: failed");
    expect(md).toContain("| 1 | 1 | 1 | 1 | 1m 23s |");
    expect(md).toContain("### Failing tests");
    expect(md).toContain("- `login.spec.ts › Login › rejects a bad password [chromium]`");
    expect(md).toContain("### Flaky tests");
  });

  it("a long list of failures is cut off with a count", () => {
    const many = {
      suites: [
        {
          title: "a.spec.ts",
          specs: Array.from({ length: 60 }, (_, i) => ({
            title: `t${i}`,
            tests: [{ status: "unexpected" }],
          })),
        },
      ],
    };
    expect(renderSummary(summarize(many))).toContain("- and 10 more");
  });

  it("no report → says the run stopped early", () => {
    expect(renderSummary(null)).toContain("no report");
  });

  it("formatDuration", () => {
    expect(formatDuration(4_400)).toBe("4s");
    expect(formatDuration(125_000)).toBe("2m 5s");
  });
});

describe("v1.5.0 — historyLine()", () => {
  const env = {
    GITHUB_RUN_ID: "991",
    GITHUB_RUN_NUMBER: "42",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "schedule",
    GITHUB_REF_NAME: "main",
    GITHUB_SHA: "abc123",
    PW_PROJECT_DIR: "apps/e2e",
  };
  const now = new Date("2026-12-03T05:17:00.000Z");

  it("is one line of JSON carrying the format version", () => {
    const line = historyLine(summarize(report), env, now);
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toEqual({
      v: HISTORY_FORMAT_VERSION,
      ts: "2026-12-03T05:17:00.000Z",
      run_id: "991",
      run_number: 42,
      run_attempt: 1,
      event: "schedule",
      branch: "main",
      sha: "abc123",
      project: "apps/e2e",
      status: "failed",
      passed: 1,
      failed: 1,
      flaky: 1,
      skipped: 1,
      total: 4,
      duration_ms: 83_401,
      failed_tests: ["login.spec.ts › Login › rejects a bad password [chromium]"],
      flaky_tests: ["login.spec.ts › Login › rejects a bad password [firefox]"],
    });
    expect(HISTORY_FORMAT_VERSION).toBe(1);
  });

  it("a run with no report is still recorded", () => {
    const line = JSON.parse(historyLine(null, {}, now));
    expect(line).toMatchObject({ v: 1, status: "no-report", total: 0, project: "." });
  });
});
