window.__ModuleLoader__.load({
  id: "@lmk/dsh-llm-wiki",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var React = __toESM(require("react"), 1);
var NS = "llm-wiki";
var zh = {
  title: "\u8BB0\u5FC6\u5BAB\u6BBF",
  compile: "\u7ACB\u5373\u7F16\u8BD1",
  lint: "\u4F53\u68C0",
  search: "\u641C\u7D22",
  searchPlaceholder: "\u641C\u95E8\u3001\u77E5\u8BC6\u9875\u3001\u62BD\u5C49\u5173\u952E\u8BCD\u2026",
  palace: "\u5BAB\u6BBF",
  inbox: "\u95E8\u5385\uFF08\u5F85\u5F52\u6863\uFF09",
  corridors: "\u5ECA\u9053",
  wings: "\u7FFC",
  rooms: "\u5BA4",
  pages: "\u9875",
  drawers: "\u62BD\u5C49",
  noResults: "\u6CA1\u6709\u641C\u5230\u76F8\u5173\u8BB0\u5FC6\u3002",
  resultsTitle: "\u641C\u7D22\u7ED3\u679C",
  empty: "\u4ECE\u5DE6\u4FA7\u9009\u4E00\u6247\u95E8\u3001\u4E00\u5F20\u9875\uFF0C\u6216\u641C\u7D22\u8BB0\u5FC6\u3002",
  emptyTree: "\u8FD9\u5EA7\u8BB0\u5FC6\u5BAB\u8FD8\u662F\u7A7A\u7684\u3002",
  readonly: "\u53EA\u8BFB",
  editable: "\u53EF\u7F16\u8F91",
  save: "\u4FDD\u5B58",
  saved: "\u5DF2\u4FDD\u5B58\u3002",
  discard: "\u5F53\u524D\u9875\u9762\u6709\u672A\u4FDD\u5B58\u7684\u4FEE\u6539\uFF0C\u786E\u5B9A\u653E\u5F03\u5E76\u5207\u6362\uFF1F",
  toggleMaster: "\u603B\u5F00\u5173",
  toggleCapture: "\u6355\u83B7",
  toggleCompile: "\u81EA\u52A8\u7F16\u8BD1",
  toggleRecall: "\u81EA\u52A8\u53EC\u56DE",
  toggleIdle: "\u7A7A\u95F2\u7F16\u8BD1",
  idleAfterMin: "\u7A7A\u95F2\u540E(\u5206)",
  idleAfterMinTitle: "\u65E0\u4F1A\u8BDD\u6D3B\u52A8\u591A\u4E45\u540E\u5224\u5B9A\u4E3A\u7A7A\u95F2\uFF08\u5206\u949F\uFF09",
  idleIntervalMin: "\u5DE1\u68C0(\u5206)",
  idleIntervalMinTitle: "\u7A7A\u95F2\u5DE1\u68C0\u95F4\u9694\uFF08\u5206\u949F\uFF09",
  compileModel: "\u9986\u5458\u6A21\u578B",
  compileModelEmpty: "\u81EA\u52A8\uFF08\u6CBF\u7528\u4F1A\u8BDD/\u9ED8\u8BA4\uFF09",
  autoModel: "\u81EA\u52A8\uFF08\u6CBF\u7528\u6700\u8FD1\u4F1A\u8BDD / \u9ED8\u8BA4\u6A21\u578B\uFF09",
  refreshModels: "\u5237\u65B0\u6A21\u578B",
  modelsLoading: "\u6B63\u5728\u8BFB\u53D6\u5DF2\u914D\u7F6E\u6A21\u578B\u2026",
  modelsError: "\u6A21\u578B\u76EE\u5F55\u52A0\u8F7D\u5931\u8D25",
  noModels: "\u672A\u8BFB\u5230\u5DF2\u914D\u7F6E\u6A21\u578B",
  manualModel: "\u5F53\u524D\u624B\u52A8",
  saveModel: "\u4FDD\u5B58\u6A21\u578B",
  configSaved: "\u914D\u7F6E\u5DF2\u4FDD\u5B58\u3002",
  pending: "\u95E8\u5385",
  lastCompile: "\u4E0A\u6B21\u7F16\u8BD1",
  never: "\u4ECE\u672A",
  status: "\u72B6\u6001",
  issues: "\u4F53\u68C0\u7ED3\u679C",
  noIssues: "\u4F53\u68C0\u901A\u8FC7\uFF0C\u672A\u53D1\u73B0\u95EE\u9898\u3002",
  error: "\u51FA\u9519",
  refreshTree: "\u5237\u65B0\u6811",
  loading: "\u52A0\u8F7D\u4E2D\u2026",
  pageHint: "\u77E5\u8BC6\u9875\u53EF\u7F16\u8F91\uFF08\u542B frontmatter\uFF09\uFF1B\u4E0D\u5F97\u51FA\u73B0 [[ \u6216 ]] \u53CC\u94FE\u5199\u6CD5\u3002",
  compiled: "\u5DF2\u8BF7\u6C42\u7F16\u8BD1\uFF0C\u7A0D\u540E\u5237\u65B0\u67E5\u770B\u7ED3\u679C\u3002",
  compileEmpty: "\u95E8\u5385\u4E3A\u7A7A\uFF0C\u65E0\u9700\u7F16\u8BD1\u3002",
  compiling: "\u6B63\u5728\u8BF7\u6C42\u9986\u5458\u2026",
  compileOutput: "\u7F16\u8BD1\u8F93\u51FA",
  compileTimeout: "\u7B49\u5F85\u7F16\u8BD1\u8D85\u65F6\uFF0C\u5DF2\u89E3\u9664\u6309\u94AE\u9501\u5B9A\uFF1B\u53EF\u518D\u6B21\u70B9\u51FB\u91CD\u8BD5\u3002",
  compileBusyHint: "\u6B63\u5728\u7F16\u8BD1\u4E2D\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u6216\u8D85\u65F6\u540E\u518D\u8BD5\u3002",
  savePage: "\u4FDD\u5B58\u9875\u9762",
  model: "\u6A21\u578B",
  lastError: "\u4E0A\u6B21\u9519\u8BEF",
  recallBudget: "\u53EC\u56DE\u9884\u7B97(\u5B57)",
  recallBudgetTitle: "\u5355\u6B21\u53EC\u56DE\u6CE8\u5165\u7684\u5B57\u7B26\u9884\u7B97",
  saveConfig: "\u4FDD\u5B58\u914D\u7F6E",
  palaceData: "\u5BAB",
  root: "\u6839\u76EE\u5F55",
  searchAllPalaces: "\u641C\u7D22\u5168\u90E8\u5BAB",
  close: "\u5173\u95ED"
};
var en = {
  title: "Memory Palace",
  compile: "Compile now",
  lint: "Lint",
  search: "Search",
  searchPlaceholder: "Search doors, pages, drawers\u2026",
  palace: "Palace",
  inbox: "Door hall (pending)",
  corridors: "Corridors",
  wings: "Wings",
  rooms: "Rooms",
  pages: "Pages",
  drawers: "Drawers",
  noResults: "No related memories found.",
  resultsTitle: "Search results",
  empty: "Pick a door or page on the left, or search.",
  emptyTree: "This palace is empty.",
  readonly: "read only",
  editable: "editable",
  save: "Save",
  saved: "Saved.",
  discard: "You have unsaved changes. Discard and switch?",
  toggleMaster: "Master",
  toggleCapture: "Capture",
  toggleCompile: "Auto compile",
  toggleRecall: "Auto recall",
  toggleIdle: "Idle compile",
  idleAfterMin: "Idle (min)",
  idleAfterMinTitle: "Minutes without session activity before a sweep counts as idle",
  idleIntervalMin: "Check (min)",
  idleIntervalMinTitle: "Minutes between idle sweeps",
  compileModel: "Compiler model",
  compileModelEmpty: "auto (session / default)",
  autoModel: "Auto (latest session / default model)",
  refreshModels: "Refresh models",
  modelsLoading: "Loading configured models\u2026",
  modelsError: "Model catalog failed to load",
  noModels: "No configured models found",
  manualModel: "Manual current",
  saveModel: "Save model",
  configSaved: "Configuration saved.",
  pending: "Pending",
  lastCompile: "Last compile",
  never: "never",
  status: "Status",
  issues: "Lint results",
  noIssues: "Lint passed, no issues.",
  error: "Error",
  refreshTree: "Reload tree",
  loading: "Loading\u2026",
  pageHint: "Pages are editable (including frontmatter); [[ or ]] is not allowed.",
  compiled: "Compile requested; refresh shortly for the result.",
  compileEmpty: "Door hall is empty; nothing to compile.",
  compiling: "Requesting compiler\u2026",
  compileOutput: "Compiler output",
  compileTimeout: "Compile wait timed out; the button is unlocked again.",
  compileBusyHint: "Compiling; wait for completion or timeout.",
  savePage: "Save page",
  model: "Model",
  lastError: "Last error",
  recallBudget: "Recall (chars)",
  recallBudgetTitle: "Character budget of one recall injection",
  saveConfig: "Save config",
  palaceData: "Palace",
  root: "Root",
  searchAllPalaces: "Search all palaces",
  close: "Close"
};
var C = {
  bg: "var(--dsw-alias-bg-base, #fff)",
  layer1: "var(--dsw-alias-bg-layer-1, #f7f8fa)",
  layer2: "var(--dsw-alias-bg-layer-2, #eef0f4)",
  border1: "var(--dsw-alias-border-l1, #e3e6ec)",
  border2: "var(--dsw-alias-border-l2, #c9ced8)",
  text: "var(--dsw-alias-label-primary, #1f2329)",
  sub: "var(--dsw-alias-label-secondary, #6b7280)",
  brand: "var(--dsw-alias-brand-primary, #4d6bfe)",
  error: "var(--dsw-alias-state-error-primary, #d33)",
  warn: "var(--dsw-alias-state-warn-primary, #b26a00)",
  ok: "var(--dsw-alias-state-success-primary, #1a7f37)"
};
var S = {
  root: {
    height: "100%",
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    background: C.bg,
    color: C.text,
    fontSize: 13,
    lineHeight: "1.5",
    fontFamily: "var(--dsw-font-family, system-ui, sans-serif)"
  },
  topbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    padding: "12px 16px",
    borderBottom: `1px solid ${C.border1}`,
    background: C.layer1
  },
  topTitle: { fontSize: 15, fontWeight: 600, marginRight: 8 },
  topGroup: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  select: {
    border: `1px solid ${C.border2}`,
    background: C.bg,
    color: C.text,
    borderRadius: 6,
    padding: "5px 8px",
    fontSize: 13,
    maxWidth: 260
  },
  input: {
    border: `1px solid ${C.border2}`,
    background: C.bg,
    color: C.text,
    borderRadius: 6,
    padding: "6px 9px",
    fontSize: 13,
    outline: "none",
    minWidth: 180
  },
  btn: {
    border: `1px solid ${C.border2}`,
    background: C.layer1,
    color: C.text,
    borderRadius: 6,
    padding: "5px 10px",
    fontSize: 12,
    cursor: "pointer",
    whiteSpace: "nowrap"
  },
  btnPrimary: {
    border: `1px solid ${C.brand}`,
    background: C.brand,
    color: "#fff",
    borderRadius: 6,
    padding: "5px 10px",
    fontSize: 12,
    cursor: "pointer",
    fontWeight: 600,
    whiteSpace: "nowrap"
  },
  btnDisabled: { opacity: 0.5, cursor: "default" },
  body: { display: "flex", flex: 1, minHeight: 0 },
  side: {
    width: 280,
    minWidth: 240,
    overflow: "auto",
    borderRight: `1px solid ${C.border1}`,
    padding: 10,
    background: C.layer1
  },
  main: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" },
  notice: {
    padding: "6px 16px",
    background: C.layer2,
    color: C.sub,
    fontSize: 12,
    borderBottom: `1px solid ${C.border1}`
  },
  errorBox: {
    margin: "10px 16px 0",
    padding: "8px 10px",
    border: `1px solid ${C.error}`,
    color: C.error,
    borderRadius: 6,
    background: C.layer1,
    fontSize: 12
  },
  inboxZone: { marginBottom: 10 },
  zoneTitle: { fontWeight: 600, margin: "10px 0 6px", color: C.sub, fontSize: 12 },
  nodeBtn: {
    display: "block",
    width: "100%",
    textAlign: "left",
    border: "none",
    background: "transparent",
    color: C.text,
    padding: "3px 6px",
    borderRadius: 5,
    cursor: "pointer",
    fontSize: 13,
    wordBreak: "break-word"
  },
  nodeBtnActive: { background: C.layer2, color: C.brand },
  group: { marginLeft: 10, paddingLeft: 8, borderLeft: `1px solid ${C.border1}` },
  docHead: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 16px",
    borderBottom: `1px solid ${C.border1}`,
    flexWrap: "wrap"
  },
  docAddr: { fontFamily: "ui-monospace, monospace", fontSize: 12, color: C.sub, flex: 1, wordBreak: "break-all" },
  pre: {
    margin: 0,
    padding: "12px 16px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    overflow: "auto",
    flex: 1,
    minHeight: 0,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 12.5,
    lineHeight: 1.55,
    background: C.bg
  },
  textarea: {
    margin: "12px 16px",
    padding: 12,
    flex: 1,
    minHeight: 0,
    resize: "none",
    border: `1px solid ${C.border2}`,
    borderRadius: 6,
    background: C.bg,
    color: C.text,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 12.5,
    lineHeight: 1.55,
    outline: "none",
    boxSizing: "border-box"
  },
  hint: { padding: "6px 16px", color: C.sub, fontSize: 12 },
  empty: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: C.sub,
    padding: 24,
    textAlign: "center"
  },
  searchResult: {
    border: `1px solid ${C.border1}`,
    background: C.bg,
    borderRadius: 6,
    padding: "7px 9px",
    marginBottom: 6,
    cursor: "pointer",
    display: "block",
    textAlign: "left",
    width: "100%",
    color: C.text
  },
  small: { fontSize: 11.5, color: C.sub, wordBreak: "break-word" },
  row: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
  toggle: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" },
  footer: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: "10px 14px",
    borderTop: `1px solid ${C.border1}`,
    background: C.layer1
  },
  footerRow: { display: "flex", alignItems: "center", gap: "6px 10px", flexWrap: "wrap", minWidth: 0 },
  footerGroup: { display: "flex", alignItems: "center", gap: "4px 10px", flexWrap: "wrap", minWidth: 0 },
  fieldGroup: { display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", minWidth: 0 },
  fieldLabel: { fontSize: 11.5, color: C.sub, whiteSpace: "nowrap" },
  numInput: { width: 58, minWidth: 46, padding: "4px 6px", fontSize: 12 },
  compactSelect: { minWidth: 140, maxWidth: 220, flex: "0 1 200px", padding: "4px 6px", fontSize: 12 },
  footerSep: { width: 1, height: 16, background: C.border1, flex: "none" },
  footerGrow: { flex: 1, minWidth: 0 },
  footerError: { fontSize: 11.5, color: C.error, wordBreak: "break-word", whiteSpace: "normal" },
  footerWarn: { fontSize: 11.5, color: C.warn, wordBreak: "break-word", whiteSpace: "normal" },
  inlineNotice: { fontSize: 11.5, color: C.ok, whiteSpace: "nowrap" },
  streamPre: {
    margin: 0,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 11.5,
    lineHeight: 1.5,
    color: C.text,
    maxHeight: 140,
    overflow: "auto"
  },
  badge: {
    display: "inline-block",
    padding: "1px 6px",
    borderRadius: 999,
    fontSize: 11,
    background: C.layer2,
    color: C.sub
  },
  issueRow: { padding: "4px 16px", fontSize: 12, borderBottom: `1px solid ${C.border1}` }
};
S.numInput = {
  border: `1px solid ${C.border2}`,
  background: C.bg,
  color: C.text,
  borderRadius: 6,
  outline: "none",
  boxSizing: "border-box",
  ...S.numInput
};
S.compactSelect = {
  border: `1px solid ${C.border2}`,
  background: C.bg,
  color: C.text,
  borderRadius: 6,
  boxSizing: "border-box",
  ...S.compactSelect
};
function kindLabel(kind) {
  const map = { map: "\u603B\u56FE", wing: "\u7FFC\u95E8", room: "\u5BA4\u95E8", corridor: "\u5ECA\u9053", page: "\u9875", drawer: "\u62BD\u5C49", inbox: "\u95E8\u5385" };
  return map[kind] || kind;
}
function computeBase() {
  try {
    for (const s of document.querySelectorAll('script[src*="/plugins/"]')) {
      const src = s.src || "";
      const idx = src.indexOf("/plugins/");
      if (idx !== -1) return src.slice(0, idx);
    }
    return String(document.location.pathname || "").replace(/\/+$/, "");
  } catch {
    return "";
  }
}
function apiUrl(method) {
  let base = computeBase();
  let query = "";
  const qi = base.indexOf("?");
  if (qi !== -1) {
    query = base.slice(qi);
    base = base.slice(0, qi);
  }
  if (!query && typeof document !== "undefined" && document.location.search) query = document.location.search;
  base = base.replace(/\/+$/, "");
  return `${base}/llm-wiki/api/${method}${query}`;
}
async function api(method, payload) {
  const response = await fetch(apiUrl(method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload ?? {})
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    throw new Error(`HTTP ${response.status}`);
  }
  if (!data || data.ok !== true) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`);
  }
  return data.value;
}
function PalaceIcon(props) {
  const size = props?.size || 20;
  return /* @__PURE__ */ React.createElement("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M3 21h18" }), /* @__PURE__ */ React.createElement("path", { d: "M5 21V9l7-5 7 5v12" }), /* @__PURE__ */ React.createElement("path", { d: "M9 21v-5h6v5" }), /* @__PURE__ */ React.createElement("path", { d: "M9 11h.01M15 11h.01" }));
}
function NodeButton({ text, active, onClick, depth = 0 }) {
  return /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      style: { ...S.nodeBtn, ...active ? S.nodeBtnActive : {}, paddingLeft: 6 + depth * 10 },
      onClick,
      title: text
    },
    text
  );
}
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }));
  const t = ctx.locale.bind(NS);
  function MemoryPalacePage() {
    const [overview, setOverview] = React.useState(null);
    const [palaceId, setPalaceId] = React.useState("user");
    const [tree, setTree] = React.useState(null);
    const [doc, setDoc] = React.useState(null);
    const [draft, setDraft] = React.useState("");
    const [dirty, setDirty] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const [results, setResults] = React.useState(null);
    const [issues, setIssues] = React.useState(null);
    const [feedback, setFeedback] = React.useState("");
    const [errorDismissed, setErrorDismissed] = React.useState(false);
    const [compileView, setCompileView] = React.useState(null);
    const [compileActive, setCompileActive] = React.useState(false);
    const [error, setError] = React.useState("");
    const [notice, setNotice] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [modelChoice, setModelChoice] = React.useState("");
    const [modelGroups, setModelGroups] = React.useState(null);
    const [modelsError, setModelsError] = React.useState("");
    const [budgetDraft, setBudgetDraft] = React.useState("");
    const [idleAfterDraft, setIdleAfterDraft] = React.useState("");
    const [idleIntervalDraft, setIdleIntervalDraft] = React.useState("");
    const selectedRef = React.useRef(palaceId);
    const compilePollRef = React.useRef(0);
    const compileUiTimerRef = React.useRef(null);
    selectedRef.current = palaceId;
    const fail = (e) => setError(String(e?.message || e));
    function clearPanel() {
      setIssues(null);
      setFeedback("");
      setErrorDismissed(true);
      setCompileView(null);
    }
    React.useEffect(
      () => () => {
        compilePollRef.current += 1;
        if (compileUiTimerRef.current) clearTimeout(compileUiTimerRef.current);
      },
      []
    );
    async function refreshOverview() {
      try {
        const value = await api("overview");
        setOverview(value);
        if (value?.config) {
          setBudgetDraft((prev) => prev === "" ? String(value.config.recallBudgetChars || "") : prev);
          setIdleAfterDraft((prev) => prev === "" ? String(Math.round((value.config.idleCompileDelayMs ?? 6e5) / 6e4)) : prev);
          setIdleIntervalDraft((prev) => prev === "" ? String(Math.round((value.config.idleCompileIntervalMs ?? 3e5) / 6e4)) : prev);
        }
        return value;
      } catch (e) {
        fail(e);
      }
    }
    async function loadModels() {
      clearPanel();
      setModelsError("");
      try {
        const value = await api("models");
        setModelGroups(value.groups || []);
        if (value.errors?.length) {
          setModelsError(value.errors.map((e) => `${e.provider}: ${e.message}`).join("\uFF1B"));
        }
      } catch (e) {
        setModelGroups([]);
        setModelsError(String(e?.message || e));
      }
    }
    async function loadTree(id) {
      try {
        const value = await api("tree", { palace: id });
        setTree(value.tree);
      } catch (e) {
        fail(e);
      }
    }
    React.useEffect(() => {
      refreshOverview();
      loadTree("user");
      loadModels();
    }, []);
    React.useEffect(() => {
      const c = overview?.config;
      if (!c) return;
      if (c.compileProvider && c.compileModel) setModelChoice(`${c.compileProvider}\0${c.compileModel}`);
      else if (c.compileModel) setModelChoice("__current__");
      else setModelChoice("");
    }, [overview?.config?.compileProvider, overview?.config?.compileModel]);
    React.useEffect(() => {
      setTree(null);
      loadTree(palaceId);
    }, [palaceId]);
    function changePalace(id) {
      if (id === palaceId) return;
      if (dirty && !window.confirm(t("discard"))) return;
      setPalaceId(id);
      setDoc(null);
      setDirty(false);
      clearPanel();
      setResults(null);
      setNotice(null);
    }
    async function openDoc(palace, address, { skipDirtyGuard = false } = {}) {
      if (!skipDirtyGuard && dirty && !window.confirm(t("discard"))) return;
      setError("");
      clearPanel();
      try {
        const value = await api("open", { palace, address });
        setDoc({ ...value, localAddress: address });
        setDraft(value.content || "");
        setDirty(false);
        setNotice(null);
        if (palace !== selectedRef.current) {
          setPalaceId(palace);
        }
      } catch (e) {
        fail(e);
      }
    }
    async function savePage() {
      if (!doc || !doc.editable) return;
      setBusy(true);
      setError("");
      clearPanel();
      try {
        const value = await api("savePage", {
          palace: palaceId,
          address: doc.localAddress,
          content: draft,
          expectedHash: doc.hash
        });
        setDoc({ ...doc, content: draft, hash: value.hash });
        setDirty(false);
        setNotice({ text: t("saved"), place: "doc" });
        await loadTree(palaceId);
        await refreshOverview();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    }
    async function doSearch() {
      const q = query.trim();
      if (!q) {
        setResults(null);
        return;
      }
      setError("");
      clearPanel();
      try {
        const value = await api("search", { palace: palaceId, query: q });
        setResults(value.hits || []);
      } catch (e) {
        fail(e);
      }
    }
    async function doCompile() {
      if (compileActive) return;
      const pendingNow = current?.status?.pending || 0;
      if (pendingNow === 0) return;
      setError("");
      clearPanel();
      const token = ++compilePollRef.current;
      setCompileActive(true);
      setCompileView({ active: true, lines: [t("compiling")], live: "" });
      const waitMs = Math.max(
        12e4,
        Number(overview?.config?.compileTimeoutMs || 6e4) * Math.max(1, Number(overview?.config?.compileMaxRounds || 12)) + 3e4
      );
      compileUiTimerRef.current = setTimeout(() => {
        compileUiTimerRef.current = null;
        compilePollRef.current += 1;
        setCompileActive(false);
        setCompileView(
          (prev) => prev ? { ...prev, active: false, lines: [...prev.lines || [], t("compileTimeout")], live: "" } : prev
        );
      }, waitMs);
      try {
        const value = await api("compile", { palace: palaceId });
        if (token !== compilePollRef.current) return;
        if (!value.accepted) {
          if (compileUiTimerRef.current) {
            clearTimeout(compileUiTimerRef.current);
            compileUiTimerRef.current = null;
          }
          setCompileActive(false);
          setCompileView(null);
          setFeedback(t("compileEmpty"));
          return;
        }
        const baseline = value.status?.lastCompileAt || "";
        const baselineStart = value.status?.lastStartAt || "";
        let attempts = 0;
        const poll = async () => {
          if (token !== compilePollRef.current) return;
          attempts += 1;
          try {
            const st = await api("compileStatus", { palace: palaceId });
            if (token !== compilePollRef.current) return;
            setCompileView({
              active: Boolean(st.inFlight || st.queued),
              lines: (st.progress || []).map((p) => p.text),
              live: st.liveText || ""
            });
            const changed = Boolean(st.lastCompileAt) && st.lastCompileAt !== baseline;
            const started = Boolean(st.lastStartAt) && st.lastStartAt !== baselineStart;
            const done = !st.inFlight && started && (Boolean(st.lastError) || st.pending === 0 && changed);
            if (done) {
              if (compileUiTimerRef.current) {
                clearTimeout(compileUiTimerRef.current);
                compileUiTimerRef.current = null;
              }
              setCompileActive(false);
              setCompileView((prev) => ({ ...prev || { lines: [], live: "" }, active: false }));
              await refreshOverview();
              await loadTree(selectedRef.current);
              return;
            }
            if (attempts > 5e3) {
              setCompileActive(false);
              setCompileView((prev) => ({ ...prev || { lines: [], live: "" }, active: false }));
              return;
            }
            setTimeout(poll, 350);
          } catch (err) {
            if (token === compilePollRef.current) fail(err);
          }
        };
        setTimeout(poll, 80);
      } catch (e) {
        if (compileUiTimerRef.current) {
          clearTimeout(compileUiTimerRef.current);
          compileUiTimerRef.current = null;
        }
        setCompileActive(false);
        fail(e);
        setCompileView(null);
      }
    }
    async function doLint() {
      setError("");
      clearPanel();
      try {
        const value = await api("lint", { palace: palaceId });
        setIssues(value.issues || []);
      } catch (e) {
        fail(e);
      }
    }
    async function toggle(key) {
      if (!overview?.config) return;
      setError("");
      clearPanel();
      try {
        await api("updateConfig", { patch: { [key]: !overview.config[key] } });
        await refreshOverview();
      } catch (e) {
        fail(e);
      }
    }
    async function saveConfig() {
      setError("");
      clearPanel();
      try {
        const c = overview?.config || {};
        let patch;
        if (modelChoice === "") {
          patch = { compileProvider: "", compileModel: "" };
        } else if (modelChoice === "__current__") {
          patch = { compileProvider: c.compileProvider || "", compileModel: c.compileModel || "" };
        } else {
          const idx = modelChoice.indexOf("\0");
          patch = idx > 0 ? { compileProvider: modelChoice.slice(0, idx), compileModel: modelChoice.slice(idx + 1) } : { compileProvider: "", compileModel: modelChoice };
        }
        const budget = Number(budgetDraft);
        if (Number.isFinite(budget) && budget >= 200) patch.recallBudgetChars = Math.floor(budget);
        const idleAfter = Number(idleAfterDraft);
        if (Number.isFinite(idleAfter) && idleAfter >= 0) patch.idleCompileDelayMs = Math.floor(idleAfter * 6e4);
        const idleInterval = Number(idleIntervalDraft);
        if (Number.isFinite(idleInterval) && idleInterval >= 1) patch.idleCompileIntervalMs = Math.floor(idleInterval * 6e4);
        await api("updateConfig", { patch });
        setNotice({ text: t("configSaved"), place: "config" });
        await refreshOverview();
      } catch (e) {
        fail(e);
      }
    }
    const palaces = overview?.palaces || [];
    const current = palaces.find((p) => p.id === palaceId) || null;
    const config = overview?.config || null;
    const status = current?.status || null;
    const showLastError = Boolean(status?.lastError) && !errorDismissed && !issues && !feedback && !compileView;
    React.useEffect(() => {
      if (status?.lastError) {
        setErrorDismissed(false);
        setFeedback("");
      }
    }, [status?.lastError, status?.lastCompileAt]);
    const modelGroupsList = modelGroups || [];
    const cfgProvider = config?.compileProvider || "";
    const cfgModel = config?.compileModel || "";
    const cfgEncoded = cfgProvider && cfgModel ? `${cfgProvider}\0${cfgModel}` : "";
    const cfgKnown = modelGroupsList.some(
      (g) => g.id === cfgProvider && (g.models || []).some((m) => m.id === cfgModel)
    );
    function renderTree() {
      if (!tree) return /* @__PURE__ */ React.createElement("div", { style: { ...S.small, padding: 6 } }, t("loading"));
      const hasAny = tree.inbox.length || tree.wings.length || tree.corridors.length;
      if (!hasAny) return /* @__PURE__ */ React.createElement("div", { style: { ...S.small, padding: 6 } }, t("emptyTree"));
      return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: S.inboxZone }, /* @__PURE__ */ React.createElement(NodeButton, { text: `${t("inbox")}\uFF08${tree.inbox.length}\uFF09`, active: doc?.localAddress === "inbox", onClick: () => openDoc(palaceId, "inbox") })), tree.wings.map((w) => /* @__PURE__ */ React.createElement("div", { key: w.slug, style: { marginBottom: 8 } }, /* @__PURE__ */ React.createElement(NodeButton, { text: `\u{1F3DB} ${w.title || w.slug}`, active: doc?.localAddress === w.slug, onClick: () => openDoc(palaceId, w.slug) }), /* @__PURE__ */ React.createElement("div", { style: S.group }, w.rooms.map((r) => /* @__PURE__ */ React.createElement("div", { key: r.slug }, /* @__PURE__ */ React.createElement(
        NodeButton,
        {
          text: `\u{1F6AA} ${r.title || r.slug}`,
          active: doc?.localAddress === `${w.slug}/${r.slug}`,
          onClick: () => openDoc(palaceId, `${w.slug}/${r.slug}`)
        }
      ), /* @__PURE__ */ React.createElement("div", { style: S.group }, r.pages.map((p) => /* @__PURE__ */ React.createElement(
        NodeButton,
        {
          key: p.slug,
          text: `\u{1F4C4} ${p.title || p.slug}`,
          active: doc?.localAddress === `${w.slug}/${r.slug}/${p.slug}`,
          onClick: () => openDoc(palaceId, `${w.slug}/${r.slug}/${p.slug}`)
        }
      )), r.drawers.map((d) => /* @__PURE__ */ React.createElement(
        NodeButton,
        {
          key: d.id,
          text: `\u{1F5C4} ${d.id}`,
          active: doc?.localAddress === d.id,
          onClick: () => openDoc(palaceId, d.id)
        }
      )))))))), tree.corridors.length > 0 && /* @__PURE__ */ React.createElement("div", { style: { marginTop: 10 } }, /* @__PURE__ */ React.createElement("div", { style: S.zoneTitle }, t("corridors")), tree.corridors.map((c) => /* @__PURE__ */ React.createElement(
        NodeButton,
        {
          key: c.slug,
          text: `\u2194 ${c.title || c.slug}`,
          active: doc?.localAddress === `corridors/${c.slug}`,
          onClick: () => openDoc(palaceId, `corridors/${c.slug}`)
        }
      ))));
    }
    return /* @__PURE__ */ React.createElement("div", { style: S.root }, /* @__PURE__ */ React.createElement("div", { style: S.topbar }, /* @__PURE__ */ React.createElement("span", { style: S.topTitle }, "\u{1F3DB} ", t("title")), /* @__PURE__ */ React.createElement("div", { style: S.topGroup }, /* @__PURE__ */ React.createElement("label", { style: S.small }, t("palace")), /* @__PURE__ */ React.createElement("select", { style: S.select, value: palaceId, onChange: (e) => changePalace(e.target.value) }, palaces.map((p) => /* @__PURE__ */ React.createElement("option", { key: p.id, value: p.id }, p.kind === "user" ? "\u7528\u6237\u5BAB" : `\u5DE5\u4F5C\u533A\u5BAB \xB7 ${p.title.replace(/^工作区宫 · /, "")}`)))), /* @__PURE__ */ React.createElement("div", { style: S.topGroup }, /* @__PURE__ */ React.createElement(
      "input",
      {
        style: S.input,
        value: query,
        placeholder: t("searchPlaceholder"),
        onChange: (e) => setQuery(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter") doSearch();
        }
      }
    ), /* @__PURE__ */ React.createElement("button", { type: "button", style: S.btn, onClick: doSearch }, t("search"))), /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }), status && /* @__PURE__ */ React.createElement("span", { style: S.small }, t("pending"), " ", status.pending || 0, " \xB7 ", t("lastCompile"), " ", status.lastCompileAt || t("never")), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        style: compileActive || (status?.pending || 0) === 0 ? { ...S.btnPrimary, ...S.btnDisabled } : S.btnPrimary,
        disabled: compileActive || (status?.pending || 0) === 0,
        title: compileActive ? t("compileBusyHint") : (status?.pending || 0) === 0 ? t("compileEmpty") : void 0,
        onClick: doCompile
      },
      t("compile")
    ), /* @__PURE__ */ React.createElement("button", { type: "button", style: S.btn, onClick: doLint }, t("lint"))), error && /* @__PURE__ */ React.createElement("div", { style: S.errorBox }, t("error"), ": ", error), /* @__PURE__ */ React.createElement("div", { style: S.body }, /* @__PURE__ */ React.createElement("div", { style: S.side }, renderTree(), current && /* @__PURE__ */ React.createElement("div", { style: { ...S.small, marginTop: 12, borderTop: `1px solid ${C.border1}`, paddingTop: 8 } }, /* @__PURE__ */ React.createElement("div", { style: S.zoneTitle }, t("palaceData")), /* @__PURE__ */ React.createElement("div", null, t("root"), ": ", current.root), /* @__PURE__ */ React.createElement("div", null, "\u5BA4 ", current.stats?.rooms || 0, " \xB7 \u9875 ", current.stats?.pages || 0, " \xB7 \u62BD\u5C49 ", current.stats?.drawers || 0, " \xB7 \u5ECA\u9053 ", current.stats?.corridors || 0)), results && /* @__PURE__ */ React.createElement("div", { style: { marginTop: 12 } }, /* @__PURE__ */ React.createElement("div", { style: S.zoneTitle }, t("resultsTitle")), results.length === 0 && /* @__PURE__ */ React.createElement("div", { style: S.small }, t("noResults")), results.map((hit, i) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: `${hit.palaceId}-${hit.type}-${hit.address}-${i}`,
        type: "button",
        style: S.searchResult,
        onClick: () => openDoc(hit.palaceId, hit.address)
      },
      /* @__PURE__ */ React.createElement("div", { style: { fontWeight: 600 } }, hit.title),
      /* @__PURE__ */ React.createElement("div", { style: S.small }, "[", hit.type, "] ", hit.palaceKind, ":", hit.address),
      hit.snippet && /* @__PURE__ */ React.createElement("div", { style: S.small }, hit.snippet)
    )))), /* @__PURE__ */ React.createElement("div", { style: S.main }, (issues || feedback || compileView || showLastError) && /* @__PURE__ */ React.createElement("div", { style: { borderBottom: `1px solid ${C.border1}`, padding: "8px 16px", maxHeight: 180, overflow: "auto" } }, issues && /* @__PURE__ */ React.createElement("div", { style: S.zoneTitle }, t("issues")), feedback && /* @__PURE__ */ React.createElement("div", { style: S.small }, feedback), compileView && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: S.zoneTitle }, t("compileOutput"), compileView.active ? " \u2026" : ""), /* @__PURE__ */ React.createElement("pre", { style: S.streamPre }, (compileView.lines || []).join("\n"), compileView.live ? `${(compileView.lines || []).length ? "\n" : ""}${compileView.live}` : "", compileView.active ? "\n\u258C" : "")), showLastError && /* @__PURE__ */ React.createElement("div", { style: { fontSize: 12, color: C.error, wordBreak: "break-word" } }, t("lastError"), ": ", status.lastError), issues && issues.length === 0 && /* @__PURE__ */ React.createElement("div", { style: S.small }, t("noIssues")), issues && issues.map((issue, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: { fontSize: 12, color: issue.level === "error" ? C.error : C.sub } }, "[", issue.level, "] ", issue.message))), !doc ? /* @__PURE__ */ React.createElement("div", { style: S.empty }, t("empty")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: S.docHead }, /* @__PURE__ */ React.createElement("span", { style: S.badge }, kindLabel(doc.kind)), /* @__PURE__ */ React.createElement("span", { style: S.docAddr }, doc.address, doc.editable ? ` \xB7 ${t("editable")}` : ` \xB7 ${t("readonly")}`), doc.editable && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", style: dirty && !busy ? S.btnPrimary : { ...S.btnPrimary, ...S.btnDisabled }, disabled: !dirty || busy, onClick: savePage }, t("savePage")), notice?.place === "doc" && /* @__PURE__ */ React.createElement("span", { style: S.inlineNotice }, notice.text))), doc.editable ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: S.hint }, t("pageHint")), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        style: S.textarea,
        value: draft,
        onChange: (e) => {
          setDraft(e.target.value);
          setDirty(e.target.value !== (doc.content || ""));
        },
        spellCheck: false
      }
    )) : /* @__PURE__ */ React.createElement("pre", { style: S.pre }, doc.content)))), config && /* @__PURE__ */ React.createElement("div", { style: S.footer }, /* @__PURE__ */ React.createElement("div", { style: S.footerRow }, /* @__PURE__ */ React.createElement("div", { style: S.footerGroup }, /* @__PURE__ */ React.createElement("label", { style: S.toggle }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: Boolean(config.enabled), onChange: () => toggle("enabled") }), " ", t("toggleMaster")), /* @__PURE__ */ React.createElement("label", { style: S.toggle }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: Boolean(config.captureEnabled), onChange: () => toggle("captureEnabled") }), " ", t("toggleCapture")), /* @__PURE__ */ React.createElement("label", { style: S.toggle }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: Boolean(config.compileEnabled), onChange: () => toggle("compileEnabled") }), " ", t("toggleCompile")), /* @__PURE__ */ React.createElement("label", { style: S.toggle }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: Boolean(config.recallEnabled), onChange: () => toggle("recallEnabled") }), " ", t("toggleRecall")), /* @__PURE__ */ React.createElement("label", { style: S.toggle }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: Boolean(config.idleCompileEnabled), onChange: () => toggle("idleCompileEnabled") }), " ", t("toggleIdle"))), /* @__PURE__ */ React.createElement("span", { style: S.footerGrow })), /* @__PURE__ */ React.createElement("div", { style: S.footerRow }, /* @__PURE__ */ React.createElement("span", { style: S.fieldGroup }, /* @__PURE__ */ React.createElement("span", { style: S.fieldLabel }, t("compileModel")), /* @__PURE__ */ React.createElement(
      "select",
      {
        style: S.compactSelect,
        value: modelChoice,
        onChange: (e) => setModelChoice(e.target.value)
      },
      /* @__PURE__ */ React.createElement("option", { value: "" }, t("autoModel")),
      cfgModel && !cfgProvider && /* @__PURE__ */ React.createElement("option", { value: "__current__" }, t("manualModel"), ": ", cfgModel),
      cfgProvider && cfgModel && !cfgKnown && /* @__PURE__ */ React.createElement("option", { value: cfgEncoded }, t("manualModel"), ": ", cfgProvider, " / ", cfgModel),
      modelGroupsList.map((g) => /* @__PURE__ */ React.createElement("optgroup", { key: g.id, label: g.name || g.id }, (g.models || []).map((m) => /* @__PURE__ */ React.createElement("option", { key: `${g.id}:${m.id}`, value: `${g.id}\0${m.id}` }, m.name && m.name !== m.id ? `${m.name}\uFF08${m.id}\uFF09` : m.id))))
    ), /* @__PURE__ */ React.createElement("button", { type: "button", style: S.btn, onClick: loadModels }, t("refreshModels"))), /* @__PURE__ */ React.createElement("span", { style: S.footerSep }), /* @__PURE__ */ React.createElement("span", { style: S.fieldGroup, title: t("recallBudgetTitle") }, /* @__PURE__ */ React.createElement("span", { style: S.fieldLabel }, t("recallBudget")), /* @__PURE__ */ React.createElement(
      "input",
      {
        style: S.numInput,
        value: budgetDraft,
        onChange: (e) => setBudgetDraft(e.target.value)
      }
    )), /* @__PURE__ */ React.createElement("span", { style: S.fieldGroup, title: t("idleAfterMinTitle") }, /* @__PURE__ */ React.createElement("span", { style: S.fieldLabel }, t("idleAfterMin")), /* @__PURE__ */ React.createElement(
      "input",
      {
        style: S.numInput,
        value: idleAfterDraft,
        onChange: (e) => setIdleAfterDraft(e.target.value)
      }
    )), /* @__PURE__ */ React.createElement("span", { style: S.fieldGroup, title: t("idleIntervalMinTitle") }, /* @__PURE__ */ React.createElement("span", { style: S.fieldLabel }, t("idleIntervalMin")), /* @__PURE__ */ React.createElement(
      "input",
      {
        style: S.numInput,
        value: idleIntervalDraft,
        onChange: (e) => setIdleIntervalDraft(e.target.value)
      }
    )), /* @__PURE__ */ React.createElement("span", { style: S.footerGrow }), notice?.place === "config" && /* @__PURE__ */ React.createElement("span", { style: S.inlineNotice }, notice.text), /* @__PURE__ */ React.createElement("button", { type: "button", style: S.btnPrimary, onClick: saveConfig }, t("saveConfig"))), (modelGroups === null || modelGroups && modelGroupsList.length === 0 && !modelsError || modelsError) && /* @__PURE__ */ React.createElement("div", { style: S.footerRow }, modelGroups === null && /* @__PURE__ */ React.createElement("span", { style: S.small }, t("modelsLoading")), modelGroups && modelGroupsList.length === 0 && !modelsError && /* @__PURE__ */ React.createElement("span", { style: S.small }, t("noModels")), modelsError && /* @__PURE__ */ React.createElement("span", { style: S.footerWarn }, t("modelsError"), ": ", modelsError))));
  }
  ctx.slots.inject(
    "sidebar.panellist",
    () => ctx.slots.register(
      { name: "sidebar.panellist", id: "llm-wiki", order: 8, label: () => t("title") },
      PalaceIcon
    )
  );
  ctx.slots.inject(
    "main",
    () => ctx.slots.register(
      { name: "main", key: "llm-wiki" },
      MemoryPalacePage
    )
  );
}
var inject = ["slots", "locale"];

    var __flat = {};
    for (var __k in module.exports) __flat[__k] = module.exports[__k];
    Object.defineProperty(__flat, Symbol.toStringTag, { value: 'Module' });
    return __flat;
  },
});
