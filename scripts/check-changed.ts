/// <reference types="node" />
import nodeProcess from "node:process";
import * as NodeUrl from "node:url";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Argument, Command, Flag } from "effect/cli";
import * as Console from "effect/Console";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const DEFAULT_TIMEOUT_SECONDS = 600;

export class CheckChangedError extends Schema.TaggedError<CheckChangedError>()(
  "CheckChangedError",
  { message: Schema.String },
) {}

type WorkspaceArea = {
  readonly prefix: string;
  readonly checkDirs: ReadonlyArray<string>;
  readonly testDirs: ReadonlyArray<string>;
  readonly runDbCheck?: boolean;
};

const WORKSPACE_AREAS: ReadonlyArray<WorkspaceArea> = [
  {
    prefix: "packages/contracts/",
    checkDirs: [
      "packages/contracts",
      "packages/auth",
      "packages/services",
      "packages/sync",
      "packages/client-db",
      "apps/auth",
      "apps/server",
      "apps/desktop",
    ],
    testDirs: [
      "packages/contracts",
      "packages/sync",
      "packages/client-db",
      "apps/server",
      "apps/desktop",
    ],
  },
  {
    prefix: "packages/sync/",
    checkDirs: ["packages/sync", "packages/client-db", "apps/server", "apps/desktop"],
    testDirs: ["packages/sync", "packages/client-db", "apps/server", "apps/desktop"],
  },
  {
    prefix: "packages/db/",
    checkDirs: [
      "packages/db",
      "packages/contracts",
      "packages/sync",
      "packages/client-db",
      "apps/auth",
      "apps/server",
    ],
    testDirs: ["packages/auth", "apps/auth", "packages/sync", "packages/client-db", "apps/server"],
    runDbCheck: true,
  },
  {
    prefix: "packages/client-db/",
    checkDirs: ["packages/client-db", "apps/desktop"],
    testDirs: ["packages/client-db", "apps/desktop"],
  },
  {
    prefix: "packages/auth/",
    checkDirs: ["packages/auth", "apps/auth", "apps/server", "apps/desktop"],
    testDirs: ["packages/auth", "apps/auth", "apps/server", "apps/desktop"],
  },
  {
    prefix: "packages/services/",
    checkDirs: ["packages/services", "packages/client-db", "apps/desktop"],
    testDirs: ["packages/client-db", "apps/desktop"],
  },
  {
    prefix: "packages/worker-runtime/",
    checkDirs: ["packages/worker-runtime", "apps/auth", "apps/server"],
    testDirs: ["apps/auth", "apps/server"],
  },
  {
    prefix: "apps/auth/",
    checkDirs: ["apps/auth"],
    testDirs: ["apps/auth"],
  },
  {
    prefix: "apps/server/",
    checkDirs: ["apps/server"],
    testDirs: ["apps/server"],
  },
  {
    prefix: "apps/desktop/",
    checkDirs: ["apps/desktop"],
    testDirs: ["apps/desktop"],
  },
  {
    prefix: "infra/",
    checkDirs: ["infra", "apps/auth", "apps/server", "apps/desktop"],
    testDirs: ["apps/auth", "apps/server", "apps/desktop"],
  },
];

const ROOT_FULL_CHECK_FILES: ReadonlySet<string> = new Set([
  "vite.config.ts",
  "package.json",
  "pnpm-workspace.yaml",
  "pnpm-lock.yaml",
  "tsconfig.json",
]);

const CODE_FILE = /\.(?:[cm]?[jt]sx?|jsonc?|css)$/;

const isRootConfigChange = (file: string): boolean =>
  ROOT_FULL_CHECK_FILES.has(file) || file.startsWith("tools/oxlint/");

export type PlannedStep = {
  readonly name: string;
  readonly args: ReadonlyArray<string>;
};

export type VerificationPlan = {
  readonly full: boolean;
  readonly fullReasons: ReadonlyArray<string>;
  readonly matchedAreas: ReadonlyArray<string>;
  readonly checkDirs: ReadonlyArray<string>;
  readonly testDirs: ReadonlyArray<string>;
  readonly runDbCheck: boolean;
  readonly steps: ReadonlyArray<PlannedStep>;
};

export const computePlan = (
  files: ReadonlyArray<string>,
  existingFiles: ReadonlySet<string>,
): VerificationPlan => {
  const fullReasons = files.filter(isRootConfigChange);
  const full = fullReasons.length > 0;

  const matchedAreas = new Set<string>();
  const checkDirs = new Set<string>();
  const testDirs = new Set<string>();
  const extraCheckFiles = new Set<string>();
  let runDbCheck = full;

  for (const file of files) {
    let matched = false;
    for (const area of WORKSPACE_AREAS) {
      if (!file.startsWith(area.prefix)) continue;
      matched = true;
      matchedAreas.add(area.prefix.slice(0, -1));
      for (const dir of area.checkDirs) checkDirs.add(dir);
      for (const dir of area.testDirs) testDirs.add(dir);
      if (area.runDbCheck === true) runDbCheck = true;
    }
    if (!matched && existingFiles.has(file) && CODE_FILE.test(file)) {
      extraCheckFiles.add(file);
    }
  }

  const sortedAreas = [...matchedAreas].sort();
  const sortedCheckDirs = [...checkDirs].sort();
  const sortedTestDirs = [...testDirs].sort();
  const sortedExtraFiles = [...extraCheckFiles].sort();

  const steps: Array<PlannedStep> = [];

  if (full) {
    steps.push({ name: "vp check (full)", args: ["check"] });
    steps.push({ name: "vp run -r check", args: ["run", "-r", "check"] });
    steps.push({ name: "vp test (full)", args: ["test", "run"] });
  } else {
    const checkTargets = [...sortedCheckDirs, ...sortedExtraFiles];
    if (checkTargets.length > 0) {
      steps.push({
        name: `vp check (${checkTargets.length} targets)`,
        args: ["check", "--no-error-on-unmatched-pattern", ...checkTargets],
      });
    }
    if (runDbCheck) {
      steps.push({ name: "vp run -r check (@store/db)", args: ["run", "-r", "check"] });
    }
    if (sortedTestDirs.length > 0) {
      steps.push({
        name: `vp test (${sortedTestDirs.join(", ")})`,
        args: ["test", "run", ...sortedTestDirs],
      });
    }
  }

  return {
    full,
    fullReasons,
    matchedAreas: sortedAreas,
    checkDirs: sortedCheckDirs,
    testDirs: sortedTestDirs,
    runDbCheck,
    steps,
  };
};

type Outcome = "pass" | "FAIL" | "TIMEOUT";

type ExecResult = {
  readonly outcome: Outcome;
  readonly output: string;
};

type StepResult = {
  readonly name: string;
  readonly outcome: Outcome;
  readonly elapsed: string;
};

const runGit = Effect.fn("CheckChanged.runGit")(function* (
  cwd: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make("git", ["-c", "core.quotePath=false", ...args], { cwd }),
      );
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          Stream.mkString(Stream.decodeText(handle.stdout)),
          Stream.mkString(Stream.decodeText(handle.stderr)),
          handle.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      if (exitCode !== 0) {
        return yield* new CheckChangedError({
          message: `git ${args.join(" ")} exited with ${exitCode}: ${stderr.trim()}`,
        });
      }
      return stdout;
    }),
  ).pipe(
    Effect.mapError((error) =>
      error instanceof CheckChangedError
        ? error
        : new CheckChangedError({ message: `git ${args.join(" ")} failed: ${String(error)}` }),
    ),
  );
});

const gitNullPaths = (cwd: string, args: ReadonlyArray<string>) =>
  runGit(cwd, args).pipe(Effect.map((stdout) => stdout.split("\0").filter(Boolean)));

const resolveBase = Effect.fn("CheckChanged.resolveBase")(function* (
  root: string,
  explicitRef: Option.Option<string>,
) {
  if (Option.isSome(explicitRef)) {
    const ref = explicitRef.value;
    const base = (yield* runGit(root, ["merge-base", "HEAD", ref])).trim();
    return { ref, base };
  }

  const candidates = ["origin/main", "main"] as const;
  let closest: { readonly ref: string; readonly base: string; readonly ahead: number } | undefined;

  for (const ref of candidates) {
    const base = yield* runGit(root, ["merge-base", "HEAD", ref]).pipe(
      Effect.map((output) => output.trim()),
      Effect.orElseSucceed(() => undefined),
    );
    if (base === undefined || base.length === 0) continue;
    const aheadText = yield* runGit(root, ["rev-list", "--count", `${base}..HEAD`]).pipe(
      Effect.map((output) => output.trim()),
      Effect.orElseSucceed(() => "0"),
    );
    const ahead = Number(aheadText);
    if (closest === undefined || ahead < closest.ahead) {
      closest = { ref, base, ahead };
    }
    if (ahead === 0) break;
  }

  if (closest === undefined) {
    const head = yield* runGit(root, ["rev-parse", "HEAD"]).pipe(
      Effect.map((output) => output.trim()),
      Effect.orElseSucceed(() => undefined),
    );
    if (head !== undefined && head.length > 0) {
      return { ref: "HEAD", base: head };
    }
    return yield* new CheckChangedError({
      message: "No git merge-base found for origin/main, main, or HEAD. Pass an explicit ref.",
    });
  }
  return { ref: closest.ref, base: closest.base };
});

const runVpStep = Effect.fn("CheckChanged.runVpStep")(function* (
  root: string,
  step: PlannedStep,
  timeoutSeconds: number,
  compact: boolean,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const env = nodeProcess.stdout.isTTY ? { FORCE_COLOR: "1" } : {};

  const exec: Effect.Effect<ExecResult> = Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make("vp", [...step.args], {
          cwd: root,
          env,
          extendEnv: true,
          forceKillAfter: Duration.seconds(5),
        }),
      );
      const [output, exitCode] = yield* Effect.all(
        [Stream.mkString(Stream.decodeText(handle.all)), handle.exitCode],
        { concurrency: 2 },
      );
      const outcome: Outcome = exitCode === 0 ? "pass" : "FAIL";
      return { outcome, output: output.trimEnd() } satisfies ExecResult;
    }),
  ).pipe(
    Effect.catch((error) =>
      Effect.succeed({ outcome: "FAIL", output: String(error) } satisfies ExecResult),
    ),
    Effect.timeoutOrElse({
      duration: Duration.seconds(timeoutSeconds),
      orElse: () =>
        Effect.succeed({
          outcome: "TIMEOUT",
          output: `Step exceeded ${timeoutSeconds}s timeout and was terminated.`,
        } satisfies ExecResult),
    }),
  );

  const [duration, result] = yield* Effect.timed(exec);
  const elapsedSeconds = Duration.toMillis(duration) / 1000;
  const elapsed =
    result.outcome === "TIMEOUT" ? `>${timeoutSeconds}s` : `${elapsedSeconds.toFixed(1)}s`;

  if (!compact || result.outcome !== "pass") {
    yield* Console.log(`\n> vp ${step.args.join(" ")}  [${result.outcome}]  ${elapsed}`);
    if (result.output.length > 0) {
      yield* Console.log(result.output);
    }
  }

  return { name: step.name, outcome: result.outcome, elapsed } satisfies StepResult;
});

const checkChanged = Effect.fn("CheckChanged.run")(function* (input: {
  readonly ref: Option.Option<string>;
  readonly dryRun: boolean;
  readonly compact: boolean;
  readonly timeout: Option.Option<number>;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const timeoutSeconds = Option.getOrElse(input.timeout, () => DEFAULT_TIMEOUT_SECONDS);
  if (timeoutSeconds < 1) {
    return yield* new CheckChangedError({ message: "--timeout must be a positive integer." });
  }

  const { ref, base } = yield* resolveBase(root, input.ref);
  const [diffFiles, untrackedFiles] = yield* Effect.all(
    [
      gitNullPaths(root, ["diff", "-z", "--name-only", "--no-renames", base, "--"]),
      gitNullPaths(root, ["ls-files", "-z", "--others", "--exclude-standard"]),
    ],
    { concurrency: 2 },
  );
  const files = [...new Set([...diffFiles, ...untrackedFiles])].sort();

  if (files.length === 0) {
    yield* Console.log(`check:changed: no changes since ${base.slice(0, 12)} (${ref}).`);
    return true;
  }

  const existingList = yield* Effect.filter(files, (file) => fs.exists(path.join(root, file)));
  const plan = computePlan(files, new Set(existingList));

  yield* Console.log(
    `check:changed: ${files.length} changed file(s) since ${base.slice(0, 12)} (${ref})`,
  );
  if (plan.full) {
    yield* Console.log(`  mode: full (root config changed: ${plan.fullReasons.join(", ")})`);
  } else {
    yield* Console.log(
      `  areas: ${plan.matchedAreas.length > 0 ? plan.matchedAreas.join(", ") : "(non-workspace files)"}`,
    );
    yield* Console.log(
      `  tests: ${plan.testDirs.length > 0 ? plan.testDirs.join(", ") : "(none)"}`,
    );
  }

  if (plan.steps.length === 0) {
    yield* Console.log("check:changed: no code or workspace targets require verification.");
    return true;
  }

  if (input.dryRun) {
    yield* Console.log("\nPlanned commands (--dry-run):");
    for (const step of plan.steps) {
      yield* Console.log(`  - ${step.name}: vp ${step.args.join(" ")}`);
    }
    return true;
  }

  const results: Array<StepResult> = [];
  for (const step of plan.steps) {
    results.push(yield* runVpStep(root, step, timeoutSeconds, input.compact));
  }

  yield* Console.log("\ncheck:changed summary");
  for (const result of results) {
    yield* Console.log(`  ${result.outcome.padEnd(7)}  ${result.name}  (${result.elapsed})`);
  }

  return results.every((result) => result.outcome === "pass");
});

const checkChangedCommand = Command.make(
  "check-changed",
  {
    ref: Argument.String("ref").pipe(
      Argument.withDescription("Compare against the merge base with this git ref."),
      Argument.optional,
    ),
    dryRun: Flag.Boolean("dry-run").pipe(
      Flag.withDescription("Print the computed verification plan without running commands."),
      Flag.withDefault(false),
    ),
    compact: Flag.Boolean("compact").pipe(
      Flag.withDescription("Only print step output for failing or timed-out steps."),
      Flag.withDefault(false),
    ),
    timeout: Flag.Int("timeout").pipe(
      Flag.withDescription(`Per-step timeout in seconds (default ${DEFAULT_TIMEOUT_SECONDS}).`),
      Flag.optional,
    ),
  },
  (input) =>
    checkChanged(input).pipe(
      Effect.catch((error) =>
        Console.error(`check:changed: ${error.message}`).pipe(Effect.as(false)),
      ),
      Effect.flatMap((ok) =>
        Effect.sync(() => {
          if (!ok) nodeProcess.exitCode = 1;
        }),
      ),
    ),
).pipe(Command.withDescription("Run dependency-aware verification for changed workspace files."));

const isEntrypoint =
  nodeProcess.argv[1] !== undefined &&
  NodeUrl.pathToFileURL(nodeProcess.argv[1]).href === import.meta.url;

if (isEntrypoint) {
  Command.run(checkChangedCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
