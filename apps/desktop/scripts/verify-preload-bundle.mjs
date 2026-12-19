import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeVM from "node:vm";

const PRELOAD_EXECUTION_TIMEOUT_MS = 1_000;
const EXPECTED_SHELL_PORT_METHODS = ["connect"];
const EXPECTED_IPC_ON_CHANNELS = new Set(["replica:ports", "shell:port"]);
const EXPECTED_CONNECT_CHANNEL = "shell:port-request";
const ALLOWED_OPTIONAL_GLOBALS = new Set(["__SENTRY_IPC__"]);
const ALLOWED_MODULES = new Set(["electron", "electron/common", "electron/renderer"]);

const desktopPackage = JSON.parse(
  NodeFS.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const electronVersion =
  desktopPackage.devDependencies?.electron ?? desktopPackage.dependencies?.electron ?? "0.0.0";

const fail = (message, details = []) => {
  const suffix =
    details.length > 0 ? `\n${details.map((detail) => `  - ${detail}`).join("\n")}` : "";
  throw new Error(`[preload-boundary] ${message}${suffix}`);
};

const isIdentStart = (code) =>
  (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36;

const isIdentPart = (code) => isIdentStart(code) || (code >= 48 && code <= 57);

const REGEX_PREVIOUS_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "in",
  "of",
  "typeof",
  "void",
  "delete",
  "new",
  "yield",
  "await",
  "else",
  "do",
]);

const REGEX_PREVIOUS_PUNCTUATORS = new Set([
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "=",
  "!",
  "?",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "%",
  "<",
  ">",
  "=>",
]);

const DECLARATION_KEYWORDS = new Set(["function", "const", "let", "var", "class"]);

const tokenize = (source) => {
  const tokens = [];
  const templateBraceDepths = [];
  let index = 0;

  const canStartRegex = () => {
    const prev = tokens.at(-1);
    if (!prev) return true;
    if (prev.type === "ident") return REGEX_PREVIOUS_KEYWORDS.has(prev.value);
    if (prev.type === "punct") return REGEX_PREVIOUS_PUNCTUATORS.has(prev.value);
    return false;
  };

  const readQuotedString = (quote) => {
    let value = "";
    index++; // opening quote
    while (index < source.length) {
      const ch = source[index];
      if (ch === "\\") {
        value += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (ch === quote) {
        index++;
        return value;
      }
      value += ch;
      index++;
    }
    fail("unterminated string literal in preload bundle");
  };

  const readTemplateChunk = (isStart) => {
    let value = "";
    let hasExpression = false;
    while (index < source.length) {
      const ch = source[index];
      if (ch === "\\") {
        value += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (ch === "`") {
        index++;
        if (isStart && !hasExpression) {
          tokens.push({ type: "string", value });
        } else {
          tokens.push({ type: "template-part", value });
        }
        return;
      }
      if (ch === "$" && source[index + 1] === "{") {
        hasExpression = true;
        index += 2;
        tokens.push({ type: "template-part", value });
        templateBraceDepths.push(0);
        return;
      }
      value += ch;
      index++;
    }
    fail("unterminated template literal in preload bundle");
  };

  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f") {
      index++;
      continue;
    }

    if (ch === "/" && next === "/") {
      index += 2;
      while (index < source.length && source[index] !== "\n") index++;
      continue;
    }

    if (ch === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index++;
      }
      index += 2;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const value = readQuotedString(ch);
      tokens.push({ type: "string", value });
      continue;
    }

    if (ch === "`") {
      index++;
      readTemplateChunk(true);
      continue;
    }

    if (ch === "/" && canStartRegex()) {
      index++;
      let inCharClass = false;
      while (index < source.length) {
        const c = source[index];
        if (c === "\\") {
          index += 2;
          continue;
        }
        if (c === "[") {
          inCharClass = true;
        } else if (c === "]") {
          inCharClass = false;
        } else if (c === "/" && !inCharClass) {
          index++;
          while (index < source.length && isIdentPart(source.charCodeAt(index))) index++;
          break;
        }
        index++;
      }
      tokens.push({ type: "regex", value: "" });
      continue;
    }

    const code = source.charCodeAt(index);
    if (isIdentStart(code)) {
      const start = index;
      index++;
      while (index < source.length && isIdentPart(source.charCodeAt(index))) index++;
      tokens.push({ type: "ident", value: source.slice(start, index) });
      continue;
    }

    if (code >= 48 && code <= 57) {
      const start = index;
      index++;
      while (
        index < source.length &&
        (isIdentPart(source.charCodeAt(index)) || source[index] === ".")
      ) {
        index++;
      }
      tokens.push({ type: "number", value: source.slice(start, index) });
      continue;
    }

    if (ch === "{" && templateBraceDepths.length > 0) {
      templateBraceDepths[templateBraceDepths.length - 1]++;
      tokens.push({ type: "punct", value: "{" });
      index++;
      continue;
    }

    if (ch === "}" && templateBraceDepths.length > 0) {
      const depth = templateBraceDepths[templateBraceDepths.length - 1];
      if (depth === 0) {
        templateBraceDepths.pop();
        index++;
        readTemplateChunk(false);
        continue;
      }
      templateBraceDepths[templateBraceDepths.length - 1] = depth - 1;
      tokens.push({ type: "punct", value: "}" });
      index++;
      continue;
    }

    if (ch === "?" && next === ".") {
      tokens.push({ type: "punct", value: "?." });
      index += 2;
      continue;
    }

    if (ch === "=" && next === ">") {
      tokens.push({ type: "punct", value: "=>" });
      index += 2;
      continue;
    }

    tokens.push({ type: "punct", value: ch });
    index++;
  }

  return tokens;
};

const inspectBundle = (source) => {
  new NodeVM.Script(source, { filename: "preload.cjs" });

  const tokens = tokenize(source);
  const runtimeImports = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const prev = tokens[i - 1];
    const next = tokens[i + 1];

    if (token.type !== "ident" || next?.type !== "punct" || next.value !== "(") continue;
    if (prev?.type === "punct" && (prev.value === "." || prev.value === "?.")) continue;
    if (prev?.type === "ident" && DECLARATION_KEYWORDS.has(prev.value)) continue;

    if (token.value === "import") {
      fail("Desktop preload bundle contains a dynamic import() call");
    }

    if (token.value === "require") {
      const arg = tokens[i + 2];
      const close = tokens[i + 3];
      if (arg?.type !== "string" || close?.type !== "punct" || close.value !== ")") {
        fail("Desktop preload bundle contains a dynamic require() call");
      }
      runtimeImports.push(arg.value);
    }
  }

  return runtimeImports;
};

const createSandbox = () => {
  const exposedGlobals = new Map();
  const registeredListeners = new Map();
  const sentMessages = [];
  const forbiddenIpcCalls = [];
  const postedMessages = [];

  const ipcRenderer = {
    on: (channel, listener) => {
      const list = registeredListeners.get(channel) ?? [];
      list.push(listener);
      registeredListeners.set(channel, list);
    },
    once: (channel, listener) => {
      const list = registeredListeners.get(channel) ?? [];
      list.push(listener);
      registeredListeners.set(channel, list);
    },
    removeListener: () => undefined,
    send: (channel, ...args) => {
      sentMessages.push({ channel, args });
    },
    invoke: (channel) => {
      forbiddenIpcCalls.push(`invoke(${String(channel)})`);
      return Promise.resolve(undefined);
    },
    sendSync: (channel) => {
      forbiddenIpcCalls.push(`sendSync(${String(channel)})`);
      return undefined;
    },
  };

  const electron = {
    contextBridge: {
      exposeInMainWorld: (name, api) => {
        if (exposedGlobals.has(name)) {
          fail(`Desktop preload bundle exposed "${name}" more than once`);
        }
        exposedGlobals.set(name, api);
      },
    },
    ipcRenderer,
  };

  const sandboxModules = new Map([
    ["electron", electron],
    ["electron/common", electron],
    ["electron/renderer", electron],
  ]);

  const requireSandboxModule = (moduleName) => {
    if (!sandboxModules.has(moduleName)) {
      fail(`Unsupported sandbox module requested during preload execution: ${moduleName}`);
    }
    return sandboxModules.get(moduleName);
  };

  const document = Object.assign(new EventTarget(), { fullscreenElement: null });
  const window = Object.assign(new EventTarget(), {
    document,
    postMessage: (message, targetOrigin, transfer) => {
      postedMessages.push({ message, targetOrigin, transfer });
    },
  });

  const sandboxProcess = {
    contextIsolated: true,
    platform: process.platform,
    versions: { electron: electronVersion },
  };

  return {
    context: {
      console,
      document,
      process: sandboxProcess,
      require: requireSandboxModule,
      window,
    },
    exposedGlobals,
    registeredListeners,
    sentMessages,
    forbiddenIpcCalls,
    postedMessages,
  };
};

const compareStrings = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

const isRecordValue = (value) => Object.prototype.toString.call(value) === "[object Object]";

const isFunctionValue = (value) => Object.prototype.toString.call(value) === "[object Function]";

const isAllowedIpcChannel = (channel) =>
  EXPECTED_IPC_ON_CHANNELS.has(channel) || channel.startsWith("sentry-ipc.");

export const verifyPreloadBundle = (source) => {
  const runtimeImports = inspectBundle(source);
  const unsupportedImports = [...new Set(runtimeImports)]
    .filter((moduleName) => !ALLOWED_MODULES.has(moduleName))
    .toSorted(compareStrings);

  if (unsupportedImports.length > 0) {
    fail("Desktop preload bundle contains unsupported require() imports", unsupportedImports);
  }

  const sandbox = createSandbox();
  NodeVM.runInNewContext(source, sandbox.context, {
    filename: "preload.cjs",
    timeout: PRELOAD_EXECUTION_TIMEOUT_MS,
  });

  if (sandbox.forbiddenIpcCalls.length > 0) {
    fail(
      "Desktop preload bundle invoked disallowed ipcRenderer methods during load",
      sandbox.forbiddenIpcCalls,
    );
  }

  const unexpectedGlobals = [...sandbox.exposedGlobals.keys()]
    .filter((name) => name !== "shellPort" && !ALLOWED_OPTIONAL_GLOBALS.has(name))
    .toSorted(compareStrings);
  if (unexpectedGlobals.length > 0) {
    fail("Desktop preload bundle exposed unexpected globals on window", unexpectedGlobals);
  }

  const shellPort = sandbox.exposedGlobals.get("shellPort");
  if (!isRecordValue(shellPort)) {
    fail('Desktop preload bundle did not expose "shellPort" via contextBridge.exposeInMainWorld');
  }

  const shellPortKeys = Object.keys(shellPort).toSorted(compareStrings);
  if (
    shellPortKeys.length !== EXPECTED_SHELL_PORT_METHODS.length ||
    shellPortKeys.some((key, index) => key !== EXPECTED_SHELL_PORT_METHODS[index])
  ) {
    fail(
      `Desktop preload "shellPort" bridge methods mismatch: expected [${EXPECTED_SHELL_PORT_METHODS.join(", ")}], got [${shellPortKeys.join(", ")}]`,
    );
  }

  if (!isFunctionValue(shellPort.connect)) {
    fail('Desktop preload "shellPort.connect" is not a function');
  }

  const unexpectedChannels = [...sandbox.registeredListeners.keys()]
    .filter((channel) => !isAllowedIpcChannel(channel))
    .toSorted(compareStrings);
  if (unexpectedChannels.length > 0) {
    fail("Desktop preload registered listeners on unexpected IPC channels", unexpectedChannels);
  }

  const missingChannels = [...EXPECTED_IPC_ON_CHANNELS]
    .filter((channel) => !sandbox.registeredListeners.has(channel))
    .toSorted(compareStrings);
  if (missingChannels.length > 0) {
    fail("Desktop preload is missing required IPC port listeners", missingChannels);
  }

  const sentBefore = sandbox.sentMessages.length;
  shellPort.connect();
  const connectMessages = sandbox.sentMessages.slice(sentBefore);
  if (
    connectMessages.length !== 1 ||
    connectMessages[0].channel !== EXPECTED_CONNECT_CHANNEL ||
    connectMessages[0].args.length !== 0
  ) {
    fail(
      `Calling shellPort.connect() must send only "${EXPECTED_CONNECT_CHANNEL}" with no arguments`,
      connectMessages.map((msg) => `${msg.channel}(${msg.args.length} args)`),
    );
  }

  return {
    imports: [...new Set(runtimeImports)].toSorted(compareStrings),
    exposedGlobals: [...sandbox.exposedGlobals.keys()].toSorted(compareStrings),
    ipcChannels: [...sandbox.registeredListeners.keys()].toSorted(compareStrings),
  };
};

if (process.argv[1] && NodeURL.pathToFileURL(process.argv[1]).href === import.meta.url) {
  const targetPath = process.argv[2]
    ? NodePath.resolve(process.argv[2])
    : NodeURL.fileURLToPath(new URL("../dist-electron/preload.cjs", import.meta.url));
  const source = await NodeFSP.readFile(targetPath, "utf8");
  const result = verifyPreloadBundle(source);
  console.log(
    `[preload-boundary] verified ${NodePath.basename(targetPath)}: imports=[${result.imports.join(", ")}], globals=[${result.exposedGlobals.join(", ")}], channels=[${result.ipcChannels.join(", ")}]`,
  );
}
