#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.resolve(SCRIPT_DIR, "..");

const DEFAULT_BUDGETS = {
  renderer: { maxChunks: 6, maxBytes: 1_150_000 },
  preload: { maxChunks: 2, maxBytes: 100_000 },
  main: { maxChunks: 10, maxBytes: 1_700_000 },
  "replica-worker": { maxChunks: 10, maxBytes: 2_300_000 },
  "replica-reader": { maxChunks: 8, maxBytes: 1_750_000 },
  "analytics-worker": { maxChunks: 10, maxBytes: 1_800_000 },
};

const ELECTRON_SURFACES = [
  { name: "preload", entry: "preload.cjs" },
  { name: "main", entry: "main.js" },
  { name: "replica-worker", entry: "replica-worker.js" },
  { name: "replica-reader", entry: "replica-reader.js" },
  { name: "analytics-worker", entry: "analytics-worker.js" },
];

const JS_EXTENSIONS = [".js", ".mjs", ".cjs"];

const HELP_TEXT = `Usage: node apps/desktop/scripts/verify-eager-chunks.mjs [options]

Options:
  --report                Print current eager chunk metrics without failing on budget overruns
  --verbose               List every eager chunk and its size under each surface
  --json                  Emit machine-readable JSON output
  --dist <dir>            Renderer build directory (default: apps/desktop/dist)
  --dist-electron <dir>   Electron build directory (default: apps/desktop/dist-electron)
  --budgets <file>        JSON file overriding default per-surface { maxChunks, maxBytes } budgets
  -h, --help              Show this help text
`;

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function isRelativeAsset(specifier) {
  return (
    specifier.length > 0 &&
    !/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(specifier) &&
    !specifier.startsWith("//")
  );
}

function parseHtmlTagAttributes(tagText) {
  const attrs = new Map();
  const attrRe = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of tagText.matchAll(attrRe)) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attrs.set(name, value);
  }
  return attrs;
}

function parseHtmlEagerScripts(html, baseDir) {
  const entries = [];
  const tagRe = /<(script|link)\b([^>]*)>/gi;
  for (const match of html.matchAll(tagRe)) {
    const tag = match[1].toLowerCase();
    const attrs = parseHtmlTagAttributes(match[2]);
    if (tag === "script") {
      const src = attrs.get("src");
      if (src && isRelativeAsset(src)) {
        const cleaned = src.replace(/^\//, "");
        entries.push(path.resolve(baseDir, cleaned));
      }
    } else if (tag === "link") {
      const rel = (attrs.get("rel") ?? "").toLowerCase().split(/\s+/);
      const href = attrs.get("href");
      if (rel.includes("modulepreload") && href && isRelativeAsset(href)) {
        const cleaned = href.replace(/^\//, "");
        entries.push(path.resolve(baseDir, cleaned));
      }
    }
  }
  return entries;
}

function parseStaticRelativeImports(source) {
  const specifiers = new Set();
  const esmFromRe =
    /(?:^|[;\n}])\s*(?:import|export)\s*(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\}|\s+[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[\w$]+))?)\s*from\s*["'](\.[^"']+)["']/g;
  const esmSideEffectRe = /(?:^|[;\n}])\s*import\s*["'](\.[^"']+)["']/g;
  const cjsRequireRe = /\brequire\(\s*["'](\.[^"']+)["']\s*\)/g;
  for (const re of [esmFromRe, esmSideEffectRe, cjsRequireRe]) {
    for (const match of source.matchAll(re)) {
      specifiers.add(match[1]);
    }
  }
  return [...specifiers];
}

function resolveLocalChunk(fromFile, specifier, rootDir) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, ...JS_EXTENSIONS.map((ext) => `${base}${ext}`)];
  const resolvedRoot = path.resolve(rootDir);
  for (const candidate of candidates) {
    const normalized = path.resolve(candidate);
    if (!normalized.startsWith(`${resolvedRoot}${path.sep}`) && normalized !== resolvedRoot) {
      continue;
    }
    if (fs.existsSync(normalized) && fs.statSync(normalized).isFile()) {
      return normalized;
    }
  }
  return undefined;
}

function collectEagerGraph(entryFiles, rootDir) {
  const visited = new Map();
  const pending = [...entryFiles];
  while (pending.length > 0) {
    const filePath = pending.pop();
    if (filePath === undefined || visited.has(filePath)) continue;
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      throw new Error(`Missing build output file: ${path.relative(DESKTOP_ROOT, filePath)}`);
    }
    const content = fs.readFileSync(filePath, "utf8");
    const bytes = fs.statSync(filePath).size;
    visited.set(filePath, {
      file: path.relative(rootDir, filePath).replaceAll(path.sep, "/"),
      bytes,
    });
    for (const specifier of parseStaticRelativeImports(content)) {
      const target = resolveLocalChunk(filePath, specifier, rootDir);
      if (target !== undefined && !visited.has(target)) {
        pending.push(target);
      }
    }
  }
  const chunks = [...visited.values()].sort((a, b) => a.file.localeCompare(b.file));
  const totalBytes = chunks.reduce((sum, chunk) => sum + chunk.bytes, 0);
  return { chunks, chunkCount: chunks.length, totalBytes };
}

function loadBudgets(budgetPath) {
  const budgets = { ...DEFAULT_BUDGETS };
  if (!budgetPath) return budgets;
  const raw = fs.readFileSync(budgetPath, "utf8");
  const parsed = JSON.parse(raw);
  for (const [surface, override] of Object.entries(parsed)) {
    if (override === null || Array.isArray(override) || Object(override) !== override) continue;
    const base = budgets[surface] ?? {
      maxChunks: Number.POSITIVE_INFINITY,
      maxBytes: Number.POSITIVE_INFINITY,
    };
    budgets[surface] = {
      maxChunks: Number.isFinite(override.maxChunks) ? override.maxChunks : base.maxChunks,
      maxBytes: Number.isFinite(override.maxBytes) ? override.maxBytes : base.maxBytes,
    };
  }
  return budgets;
}

function evaluateSurface(name, graph, budget) {
  const violations = [];
  if (graph.chunkCount > budget.maxChunks) {
    violations.push(`chunks ${graph.chunkCount} > budget ${budget.maxChunks}`);
  }
  if (graph.totalBytes > budget.maxBytes) {
    violations.push(
      `size ${formatBytes(graph.totalBytes)} (${graph.totalBytes} B) > budget ${formatBytes(budget.maxBytes)} (${budget.maxBytes} B)`,
    );
  }
  return {
    surface: name,
    chunkCount: graph.chunkCount,
    maxChunks: budget.maxChunks,
    totalBytes: graph.totalBytes,
    maxBytes: budget.maxBytes,
    ok: violations.length === 0,
    violations,
    chunks: graph.chunks,
  };
}

function renderTable(rows) {
  const headers = ["Surface", "Chunks", "Chunk Budget", "Eager Size", "Size Budget", "Status"];
  const cells = rows.map((row) => [
    row.surface,
    String(row.chunkCount),
    String(row.maxChunks),
    formatBytes(row.totalBytes),
    formatBytes(row.maxBytes),
    row.ok ? "PASS" : "OVER",
  ]);
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...cells.map((line) => line[index].length)),
  );
  const formatRow = (cols) =>
    cols
      .map((col, index) =>
        index === 0 || index === 5 ? col.padEnd(widths[index]) : col.padStart(widths[index]),
      )
      .join("  ");
  const divider = widths.map((width) => "-".repeat(width)).join("  ");
  return [formatRow(headers), divider, ...cells.map(formatRow)].join("\n");
}

function main() {
  const { values } = parseArgs({
    options: {
      report: { type: "boolean", default: false },
      verbose: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      dist: { type: "string" },
      "dist-electron": { type: "string" },
      budgets: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
  });

  if (values.help) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  const distDir = path.resolve(values.dist ?? path.join(DESKTOP_ROOT, "dist"));
  const distElectronDir = path.resolve(
    values["dist-electron"] ?? path.join(DESKTOP_ROOT, "dist-electron"),
  );
  const budgets = loadBudgets(values.budgets ? path.resolve(values.budgets) : undefined);

  const indexHtmlPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(
      `Missing renderer build at ${path.relative(process.cwd(), indexHtmlPath)}. Run the desktop build first.`,
    );
  }
  if (!fs.existsSync(distElectronDir)) {
    throw new Error(
      `Missing Electron build directory at ${path.relative(process.cwd(), distElectronDir)}. Run the desktop build first.`,
    );
  }

  const html = fs.readFileSync(indexHtmlPath, "utf8");
  const rendererEntries = parseHtmlEagerScripts(html, distDir);
  if (rendererEntries.length === 0) {
    throw new Error(
      `No eager <script> or <link rel="modulepreload"> entries found in ${indexHtmlPath}.`,
    );
  }

  const results = [
    evaluateSurface("renderer", collectEagerGraph(rendererEntries, distDir), budgets.renderer),
  ];

  for (const surface of ELECTRON_SURFACES) {
    const entryPath = path.join(distElectronDir, surface.entry);
    const graph = collectEagerGraph([entryPath], distElectronDir);
    results.push(evaluateSurface(surface.name, graph, budgets[surface.name]));
  }

  const failing = results.filter((row) => !row.ok);

  if (values.json) {
    process.stdout.write(
      `${JSON.stringify({ mode: values.report ? "report" : "enforce", ok: failing.length === 0, surfaces: results }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`${renderTable(results)}\n`);
    if (values.verbose || failing.length > 0) {
      for (const row of results) {
        if (!values.verbose && row.ok) continue;
        process.stdout.write(
          `\n[${row.surface}] ${row.chunkCount} chunks, ${formatBytes(row.totalBytes)}\n`,
        );
        for (const chunk of row.chunks) {
          process.stdout.write(`  ${formatBytes(chunk.bytes).padStart(10)}  ${chunk.file}\n`);
        }
        for (const violation of row.violations) {
          process.stdout.write(`  OVER BUDGET: ${violation}\n`);
        }
      }
    }
  }

  if (!values.report && failing.length > 0) {
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  process.stderr.write(`verify-eager-chunks: ${String(error)}\n`);
  process.exitCode = 1;
}
