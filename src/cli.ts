/**
 * v1.5.0 — the `pw-emit` command.
 *
 *   pw-emit ci <repo> [--provider github] [--force] [--dry-run]
 *
 * Built to be started by another program with an argument array and no
 * terminal: it never prompts.
 *
 *   stdout   the absolute paths written, one per line. With `--dry-run`, the
 *            paths that would be written; nothing is written.
 *   stderr   one plain-language line when it refuses or fails.
 *   exit 0   the files were written, or were already identical.
 *   exit 1   it refused (a file exists with other content) or failed.
 *   exit 2   the arguments were not understood.
 */

import * as fs from "fs";
import * as path from "path";
import { emitCiWorkflow } from "./ciEmitter";

export interface CliIo {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
}

const USAGE = "usage: pw-emit ci <repo> [--provider github] [--force] [--dry-run]";

const DEFAULT_IO: CliIo = {
  stdout: (line) => process.stdout.write(line + "\n"),
  stderr: (line) => process.stderr.write(line + "\n"),
};

function version(): string {
  const pkg = path.resolve(__dirname, "..", "package.json");
  return JSON.parse(fs.readFileSync(pkg, "utf8")).version as string;
}

export async function runCli(argv: string[], io: CliIo = DEFAULT_IO): Promise<number> {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    (argv.length === 0 ? io.stderr : io.stdout)(USAGE);
    return argv.length === 0 ? 2 : 0;
  }
  if (argv[0] === "--version" || argv[0] === "-v") {
    io.stdout(version());
    return 0;
  }
  if (argv[0] !== "ci") {
    io.stderr(`pw-emit: unknown command "${argv[0]}". ${USAGE}`);
    return 2;
  }

  let repo: string | undefined;
  let provider: string | undefined;
  let force = false;
  let dryRun = false;
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force") force = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--provider") {
      provider = argv[++i];
      if (provider === undefined) {
        io.stderr(`pw-emit: --provider needs a value. ${USAGE}`);
        return 2;
      }
    } else if (arg.startsWith("--provider=")) provider = arg.slice("--provider=".length);
    else if (arg.startsWith("-")) {
      io.stderr(`pw-emit: unknown option "${arg}". ${USAGE}`);
      return 2;
    } else if (repo === undefined) repo = arg;
    else {
      io.stderr(`pw-emit: unexpected argument "${arg}". ${USAGE}`);
      return 2;
    }
  }
  if (repo === undefined) {
    io.stderr(`pw-emit: the project folder is missing. ${USAGE}`);
    return 2;
  }

  try {
    const result = await emitCiWorkflow({ repoDir: repo, provider, force, dryRun });
    if (result.filesSkipped.length > 0) {
      io.stderr(
        `pw-emit: ${result.filesSkipped.join(", ")} already exists with different content; nothing was written. Use --force to overwrite.`,
      );
      return 1;
    }
    for (const file of result.filesWritten) io.stdout(file);
    return 0;
  } catch (err) {
    io.stderr(`pw-emit: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
