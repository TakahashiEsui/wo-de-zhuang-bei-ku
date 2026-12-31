window.addEventListener("error", (event) => {
  const box = document.querySelector("#errorBox");
  if (box) {
    box.hidden = false;
    box.textContent = `页面出了点问题：${event.message || "未知错误"}。把这句话截图发给小缪。`;
  }
});
"use strict";

const STORAGE_KEY = "wo-de-zhuang-bei-ku.v1";
const safeStorage = {
  get(key) {
    try { return window.localStorage.getItem(key); }
    catch { return null; }
  },
  set(key, value) {
    try { window.localStorage.setItem(key, value); return true; }
    catch { return false; }
  },
  remove(key) {
    try { window.localStorage.removeItem(key); return true; }
    catch { return false; }
  },
};
const SETTINGS_KEY = "wo-de-zhuang-bei-ku.settings.v1";
const SERVER_KEY = "wo-de-zhuang-bei-ku.server.v1";
const DB_NAME = "wo-de-zhuang-bei-ku";
const DB_STORE = "screenshotQueue";
const SERVERS = { cn: "国服", global: "国际服" };
const PIECES = [
  { key: "head", name: "头" },
  { key: "arm", name: "手" },
  { key: "body", name: "身" },
  { key: "leg", name: "脚" },
];
const LINE_TYPES = [
  "攻击力",
  "优越代码伤害",
  "暴击率",
  "暴击伤害",
  "最大装弹数",
  "蓄力速度",
  "蓄力伤害",
  "命中率",
  "防御力",
  "最大生命值",
  "其他",
];
const LINE_ALIASES = [
  ["优越代码伤害", ["优越代码伤害", "优越代码", "优越伤害", "優越代碼傷害", "優越代碼", "優越傷害", "elemental damage", "elemental dmg", "ele dmg"]],
  ["最大装弹数", ["最大装弹数", "最大装弹", "装弹数", "最大裝彈數", "最大裝彈", "裝彈數", "max ammo", "maximum ammo"]],
  ["蓄力速度", ["蓄力速度", "charge speed"]],
  ["蓄力伤害", ["蓄力伤害", "charge damage", "charge dmg"]],
  ["暴击伤害", ["暴击伤害", "暴擊傷害", "critical damage", "critical dmg", "crit damage", "crit dmg"]],
  ["暴击率", ["暴击率", "暴击概率", "暴擊率", "暴擊機率", "critical rate", "crit rate"]],
  ["攻击力", ["攻击力", "攻擊力", "atk"]],
  ["命中率", ["命中率", "命中率", "hit rate"]],
  ["防御力", ["防御力", "防禦力", "def"]],
  ["最大生命值", ["最大生命值", "最大生命", "生命值", "最大生命值", "生命值", "max hp", "maximum hp"]],
];

const els = {
  list: document.querySelector("#characterList"),
  empty: document.querySelector("#emptyState"),
  search: document.querySelector("#searchInput"),
  sort: document.querySelector("#sortSelect"),
  filterPanel: document.querySelector("#filterPanel"),
  burstInput: document.querySelector("#burstInput"),
  classInput: document.querySelector("#classInput"),
  codeInput: document.querySelector("#codeInput"),
  weaponInput: document.querySelector("#weaponInput"),
  companyInput: document.querySelector("#companyInput"),
  favoriteInput: document.querySelector("#favoriteInput"),
  coreInput: document.querySelector("#coreInput"),
  dialog: document.querySelector("#editorDialog"),
  form: document.querySelector("#editorForm"),
  editorTitle: document.querySelector("#editorTitle"),
  name: document.querySelector("#nameInput"),
  server: document.querySelector("#serverInput"),
  note: document.querySelector("#noteInput"),
  level: document.querySelector("#levelInput"),
  power: document.querySelector("#powerInput"),
  portraitInput: document.querySelector("#portraitInput"),
  portraitPreview: document.querySelector("#portraitPreview"),
  portraitImg: document.querySelector("#portraitImg"),
  desired: document.querySelector("#desiredTypes"),
  piecesEditor: document.querySelector("#piecesEditor"),
  deleteBtn: document.querySelector("#deleteCharacterBtn"),
  toast: document.querySelector("#toast"),
  importInput: document.querySelector("#importInput"),
  screenshotInput: document.querySelector("#screenshotInput"),
  uploadCard: document.querySelector("#uploadCard"),
  queueSection: document.querySelector("#queueSection"),
  queueList: document.querySelector("#queueList"),
  queueSummary: document.querySelector("#queueSummary"),
  settingsDialog: document.querySelector("#settingsDialog"),
  settingsForm: document.querySelector("#settingsForm"),
  recognitionMode: document.querySelector("#recognitionMode"),
  aiSettings: document.querySelector("#aiSettings"),
  aiPreset: document.querySelector("#aiPreset"),
  aiBaseUrl: document.querySelector("#aiBaseUrl"),
  aiModel: document.querySelector("#aiModel"),
  aiApiKey: document.querySelector("#aiApiKey"),
  installBtn: document.querySelector("#installBtn"),
};

let characters = loadCharacters();
let settings = loadSettings();
let activeServer = safeStorage.get(SERVER_KEY) || "cn";
if (!["all", "cn", "global"].includes(activeServer)) activeServer = "cn";
let editingId = null;
let pendingImportQueueId = null;
let editorPortrait = "";
const FILTER_GROUPS = [
  ["职业", "classType", ["火力型", "防御型", "辅助型"]],
  ["代码", "codeType", ["燃烧", "水冷", "风压", "电击", "铁甲"]],
  ["武器", "weaponType", ["AR", "SMG", "SG", "SR", "RL", "MG"]],
  ["企业", "company", ["极乐净土", "米西利斯", "泰特拉", "朝圣者", "反常"]],
];
const activeFilters = { burst: "", favorite: false, classType: "", codeType: "", weaponType: "", company: "" };
let toastTimer = null;
let queueItems = [];
let processingQueue = false;
let ocrWorker = null;
let wakeLock = null;
let installPrompt = null;

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}
function emptyPiece() { return { lines: [] }; }
function defaultServer() { return activeServer === "global" ? "global" : "cn"; }

function emptyCharacter(name = "", server = defaultServer()) {
  return {
    id: makeId(),
    name,
    server: SERVERS[server] ? server : "cn",
    level: "",
    power: "",
    burst: "",
    classType: "",
    codeType: "",
    weaponType: "",
    company: "",
    favorite: false,
    coreLevel: "",
    portrait: "",
    note: "",
    desiredTypes: [],
    pieces: Object.fromEntries(PIECES.map((piece) => [piece.key, emptyPiece()])),
    updatedAt: new Date().toISOString(),
  };
}

function clampNumber(value, min, max, fallback) {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeLine(line) {
  if (!line || !LINE_TYPES.includes(line.type)) return null;
  return {
    type: line.type,
    tier: clampNumber(line.tier, 1, 15, ""),
    value: clampNumber(line.value, 0, 999, ""),
  };
}

function normalizeCharacter(raw) {
  const base = emptyCharacter(String(raw?.name || "").trim(), raw?.server);
  if (!base.name) return null;
  base.id = String(raw.id || base.id);
  base.note = String(raw.note || "");
  base.level = clampNumber(raw.level, 1, 999, "");
  base.power = clampNumber(raw.power, 0, 99999999, "");
  base.burst = ["I", "II", "III"].includes(raw.burst) ? raw.burst : "";
  base.classType = ["火力型", "防御型", "辅助型"].includes(raw.classType) ? raw.classType : "";
  base.codeType = ["燃烧", "水冷", "风压", "电击", "铁甲"].includes(raw.codeType) ? raw.codeType : "";
  base.weaponType = ["AR", "SMG", "SG", "SR", "RL", "MG"].includes(raw.weaponType) ? raw.weaponType : "";
  base.company = ["极乐净土", "米西利斯", "泰特拉", "朝圣者", "反常"].includes(raw.company) ? raw.company : "";
  base.favorite = Boolean(raw.favorite);
  base.coreLevel = clampNumber(raw.coreLevel, 0, 99, "");
  base.portrait = typeof raw.portrait === "string" && raw.portrait.startsWith("data:image/")
    ? raw.portrait.slice(0, 900000) : "";
  base.desiredTypes = Array.isArray(raw.desiredTypes)
    ? raw.desiredTypes.filter((type) => LINE_TYPES.includes(type))
    : [];
  base.updatedAt = String(raw.updatedAt || base.updatedAt);
  for (const piece of PIECES) {
    const lines = raw?.pieces?.[piece.key]?.lines;
    base.pieces[piece.key].lines = Array.isArray(lines)
      ? lines.slice(0, 3).map(normalizeLine).filter(Boolean)
      : [];
  }
  return base;
}

function loadCharacters() {
  try {
    const parsed = JSON.parse(safeStorage.get(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(normalizeCharacter).filter(Boolean) : [];
  } catch { return []; }
}

function loadSettings() {
  try {
    return {
      mode: "local",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "",
      apiKey: "",
      ...JSON.parse(safeStorage.get(SETTINGS_KEY) || "{}"),
    };
  } catch {
    return { mode: "local", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "", apiKey: "" };
  }
}

function saveCharacters(message) {
  const stored = safeStorage.set(STORAGE_KEY, JSON.stringify(characters));
  render();
  if (!stored) {
    showToast("角色暂时只保存在当前页面：浏览器存储空间不足或不可用。请先导出备份，再减少立绘/背景图片后重试。");
    return false;
  }
  if (message) showToast(message);
  return true;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function allLines(character) {
  return PIECES.flatMap((piece) =>
    character.pieces[piece.key].lines.map((line) => ({ ...line, piece: piece.key })));
}

function summarize(character) {
  const lines = allLines(character);
  const byType = new Map();
  for (const line of lines) {
    const item = byType.get(line.type) || { type: line.type, count: 0, total: 0, hasValue: false };
    item.count += 1;
    if (line.value !== "") { item.total += Number(line.value); item.hasValue = true; }
    byType.set(line.type, item);
  }
  const desired = new Set(character.desiredTypes);
  const pieceScores = PIECES.map((piece) => {
    const pieceLines = character.pieces[piece.key].lines;
    return {
      ...piece,
      count: pieceLines.length,
      desiredHits: pieceLines.filter((line) => desired.has(line.type)).length,
      tierTotal: pieceLines.reduce((sum, line) => sum + (Number(line.tier) || 0), 0),
    };
  });
  const weakest = [...pieceScores].sort((a, b) =>
    a.desiredHits - b.desiredHits || a.count - b.count || a.tierTotal - b.tierTotal)[0];
  return {
    lines,
    byType: [...byType.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type, "zh-CN")),
    desiredHits: lines.filter((line) => desired.has(line.type)).length,
    weakest,
  };
}

function formatValue(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function renderServerTabs() {
  document.querySelectorAll("[data-server-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.serverTab === activeServer);
  });
}

function renderCharacters() { render(); }
function render() {
  renderServerTabs();
  const keyword = els.search.value.trim().toLowerCase();
  const inServer = characters.filter((c) => activeServer === "all" || c.server === activeServer);
  const sortBy = els.sort.value;
  const visible = inServer
    .filter((c) => c.name.toLowerCase().includes(keyword))
    .filter((c) => !activeFilters.burst || c.burst === activeFilters.burst)
    .filter((c) => !activeFilters.favorite || c.favorite)
    .filter((c) => FILTER_GROUPS.every(([, field]) => !activeFilters[field] || c[field] === activeFilters[field]))
    .sort((x, y) => sortBy === "name" ? x.name.localeCompare(y.name, "zh")
      : sortBy === "level" ? (Number(y.level) || 0) - (Number(x.level) || 0)
      : (Number(y.power) || 0) - (Number(x.power) || 0));
  els.empty.hidden = inServer.length !== 0;
  els.list.innerHTML = visible.map(renderCharacter).join("");
  if (inServer.length && !visible.length) {
    els.list.innerHTML = '<section class="empty"><h2>没搜到这个角色</h2><p>换个名字试试。</p></section>';
  }
  els.list.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => openEditor(button.dataset.edit));
  });
  els.list.querySelectorAll("[data-inline-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      button.closest(".character-card").classList.toggle("editing");
    });
  });
  els.list.querySelectorAll("[data-inline-cancel]").forEach((button) => {
    button.addEventListener("click", () => renderCharacters());
  });
  els.list.querySelectorAll("[data-inline-save]").forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest(".character-card");
      const character = characters.find((item) => item.id === button.dataset.inlineSave);
      if (!character) return;
      character.name = card.querySelector('[data-inline-field="name"]').value.trim() || character.name;
      character.level = clampNumber(card.querySelector('[data-inline-field="level"]').value, 1, 999, "");
      character.power = clampNumber(card.querySelector('[data-inline-field="power"]').value, 0, 99999999, "");
      for (const piece of PIECES) {
        character.pieces[piece.key].lines = readQueueLines(card, `${character.id}-${piece.key}`);
      }
      character.updatedAt = new Date().toISOString();
      saveCharacters();
      renderCharacters();
      showToast(`${character.name} 保存好了`);
    });
  });
}

function renderCharacter(character) {
  const summary = summarize(character);
  const desiredText = character.desiredTypes.length
    ? `想要：${character.desiredTypes.join("、")} · 中了 ${summary.desiredHits} 条`
    : "还没勾选想要的词条";
  const summaryItems = summary.byType.length
    ? summary.byType.map((item) => `
        <div class="summary-item">
          <strong>${escapeHtml(item.type)} × ${item.count}</strong>
          <span>${item.hasValue ? `总数值 ${formatValue(item.total)}%` : "没记数值"}</span>
        </div>`).join("")
    : '<div class="summary-item"><strong>还没有词条</strong><span>点编辑录进去</span></div>';
  const pieces = PIECES.map((piece) => {
    const lines = character.pieces[piece.key].lines;
    const isWeakest = summary.weakest.key === piece.key && summary.lines.length > 0;
    const lineHtml = lines.length
      ? lines.map((line) => {
          const good = character.desiredTypes.includes(line.type);
          return `<li><span>${escapeHtml(line.type)}${good ? ' <span class="tag good">想要</span>' : ""}</span>
            <span>${line.tier !== "" ? `${line.tier}档` : ""}${line.value !== "" ? ` · ${formatValue(Number(line.value))}%` : ""}</span></li>`;
        }).join("")
      : '<li class="none">还没录词条</li>';
    return `<article class="piece ${isWeakest ? "weakest" : ""}">
      <h3>${piece.name}${isWeakest ? '<span class="tag warn">相对最弱</span>' : ""}</h3>
      <ul>${lineHtml}</ul>
    </article>`;
  }).join("");
  return `<article class="character-card">
    ${character.portrait
      ? `<img class="portrait" src="${character.portrait}" alt="${escapeHtml(character.name)}立绘">`
      : `<div class="portrait-empty">还没放立绘</div>`}
    <div class="character-body">
      <h2>${escapeHtml(character.name)} <span class="tag">${SERVERS[character.server]}</span></h2>
      ${(character.level !== "" || character.power !== "")
        ? `<p>${character.level !== "" ? `Lv${character.level}` : ""}${character.level !== "" && character.power !== "" ? " · " : ""}${character.power !== "" ? `战斗力 ${Number(character.power).toLocaleString()}` : ""}${character.coreLevel !== "" ? ` · 核心 ${character.coreLevel} 级` : ""}</p>` : ""}
      <div class="card-tags">
        ${character.favorite ? '<span class="tag good">★ 收藏</span>' : ""}
        ${character.burst ? `<span class="tag">${character.burst}</span>` : ""}
        ${[character.classType, character.codeType, character.weaponType, character.company]
          .filter(Boolean).map((v) => `<span class="tag">${escapeHtml(v)}</span>`).join("")}
      </div>
      <p>${escapeHtml(desiredText)} · 共 ${summary.lines.length}/12 条</p>
      <div class="summary-grid">${summaryItems}</div>
      ${character.note ? `<p class="note">备注：${escapeHtml(character.note)}</p>` : ""}
      <div class="inline-edit" data-inline-panel="${escapeHtml(character.id)}">
        <div class="inline-fields">
          <input data-inline-field="name" value="${escapeHtml(character.name)}" aria-label="名字">
          <input data-inline-field="level" type="number" placeholder="等级" value="${character.level}" aria-label="等级">
          <input data-inline-field="power" type="number" placeholder="战斗力" value="${character.power}" aria-label="战斗力">
        </div>
        ${PIECES.map((piece) => `
          <h3>${piece.name}</h3>
          ${queueLineRows(`${character.id}-${piece.key}`, character.pieces[piece.key].lines)}`).join("")}
        <div class="card-actions">
          <button type="button" class="primary" data-inline-save="${escapeHtml(character.id)}">保存这个角色</button>
          <button type="button" data-inline-cancel="${escapeHtml(character.id)}">取消</button>
        </div>
      </div>
      <div class="card-actions">
        <button type="button" data-edit="${escapeHtml(character.id)}">编辑</button>
      </div>
    </div>
  </article>`;
}

function buildDesiredEditor(selected = []) {
  els.desired.innerHTML = LINE_TYPES.map((type) => `
    <label class="chip">
      <input type="checkbox" value="${escapeHtml(type)}" ${selected.includes(type) ? "checked" : ""}>
      ${escapeHtml(type)}
    </label>`).join("");
}

function buildPiecesEditor(character) {
  els.piecesEditor.innerHTML = PIECES.map((piece) => {
    const lines = character.pieces[piece.key].lines;
    const rows = [0, 1, 2].map((index) => {
      const line = lines[index] || { type: "", tier: "", value: "" };
      const options = ['<option value="">不填这一条</option>']
        .concat(LINE_TYPES.map((type) =>
          `<option value="${escapeHtml(type)}" ${line.type === type ? "selected" : ""}>${escapeHtml(type)}</option>`))
        .join("");
      return `<div class="line-row" data-piece="${piece.key}">
        <label>词条 ${index + 1}<select data-field="type">${options}</select></label>
        <label>档位<input data-field="tier" type="number" min="1" max="15" step="1" value="${line.tier}" placeholder="1-15"></label>
        <label>数值 %<input data-field="value" type="number" min="0" step="0.01" value="${line.value}" placeholder="比如 11.81"></label>
      </div>`;
    }).join("");
    return `<section class="piece-editor"><h3>${piece.name}</h3>${rows}</section>`;
  }).join("");
}

function openEditor(id = null, draft = null, importQueueId = null) {
  const character = draft || (id ? characters.find((item) => item.id === id) : emptyCharacter());
  if (!character) return;
  editingId = id;
  pendingImportQueueId = importQueueId;
  els.editorTitle.textContent = id ? `编辑 ${character.name}` : "添加角色";
  els.name.value = character.name;
  els.server.value = character.server;
  els.burstInput.value = character.burst || "";
  els.classInput.value = character.classType || "";
  els.codeInput.value = character.codeType || "";
  els.weaponInput.value = character.weaponType || "";
  els.companyInput.value = character.company || "";
  els.favoriteInput.checked = Boolean(character.favorite);
  els.coreInput.value = character.coreLevel ?? "";
  els.level.value = character.level;
  els.power.value = character.power;
  editorPortrait = character.portrait || "";
  syncPortraitPreview();
  els.note.value = character.note;
  els.deleteBtn.hidden = !id;
  buildDesiredEditor(character.desiredTypes);
  els.piecesEditor.innerHTML = "";
  els.dialog.showModal();
  els.name.focus();
}

function readEditor() {
  const character = editingId
    ? structuredClone(characters.find((item) => item.id === editingId))
    : emptyCharacter();
  character.name = els.name.value.trim();
  character.server = els.server.value;
  character.burst = els.burstInput.value;
  character.classType = els.classInput.value;
  character.codeType = els.codeInput.value;
  character.weaponType = els.weaponInput.value;
  character.company = els.companyInput.value;
  character.favorite = els.favoriteInput.checked;
  character.coreLevel = clampNumber(els.coreInput.value, 0, 99, "");
  character.level = clampNumber(els.level.value, 1, 999, "");
  character.power = clampNumber(els.power.value, 0, 99999999, "");
  character.portrait = editorPortrait;
  character.note = els.note.value.trim();
  character.desiredTypes = [...els.desired.querySelectorAll("input:checked")].map((input) => input.value);
  character.updatedAt = new Date().toISOString();
  for (const piece of PIECES) {
    const rows = els.piecesEditor.querySelectorAll(`[data-piece="${piece.key}"]`);
    if (!rows.length) continue;
    character.pieces[piece.key].lines = [...rows].map((row) => ({
      type: row.querySelector('[data-field="type"]').value,
      tier: clampNumber(row.querySelector('[data-field="tier"]').value, 1, 15, ""),
      value: clampNumber(row.querySelector('[data-field="value"]').value, 0, 999, ""),
    })).filter((line) => line.type);
  }
  return normalizeCharacter(character);
}

/* ---------- 截图队列：存在 IndexedDB，关掉页面也不会丢 ---------- */

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) {
        request.result.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbAction(mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const store = tx.objectStore(DB_STORE);
    const request = action(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}
const dbPut = (item) => dbAction("readwrite", (store) => store.put(item));
const dbDelete = (id) => dbAction("readwrite", (store) => store.delete(id));
const dbAll = () => dbAction("readonly", (store) => store.getAll());

async function refreshQueue() {
  queueItems = (await dbAll()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  renderQueue();
}

function queueStatusText(item) {
  return {
    pending: "排队中",
    processing: `识别中 ${Math.round((item.progress || 0) * 100)}%`,
    done: "识别完，等你确认",
    failed: "识别失败",
  }[item.status] || item.status;
}

function queueLineRows(group, lines) {
  return [0, 1, 2].map((index) => {
    const line = lines[index] || { type: "", tier: "", value: "" };
    const options = ['<option value="">不填这一条</option>']
      .concat(LINE_TYPES.map((type) =>
        `<option value="${escapeHtml(type)}" ${line.type === type ? "selected" : ""}>${escapeHtml(type)}</option>`))
      .join("");
    return `<div class="queue-line-row" data-group="${group}">
      <select data-field="type" aria-label="词条种类">${options}</select>
      <input data-field="tier" type="number" min="1" max="15" placeholder="档" value="${line.tier ?? ""}" aria-label="档位">
      <input data-field="value" type="number" min="0" step="0.01" placeholder="数值%" value="${line.value ?? ""}" aria-label="数值">
    </div>`;
  }).join("");
}

function readQueueLines(card, group) {
  return [...card.querySelectorAll(`.queue-line-row[data-group="${group}"]`)]
    .map((row) => normalizeLine({
      type: row.querySelector('[data-field="type"]').value,
      tier: row.querySelector('[data-field="tier"]').value,
      value: row.querySelector('[data-field="value"]').value,
    }))
    .filter(Boolean)
    .slice(0, 3);
}

function renderQueue() {
  els.queueSection.hidden = queueItems.length === 0;
  const pending = queueItems.filter((i) => i.status === "pending" || i.status === "processing").length;
  const done = queueItems.filter((i) => i.status === "done").length;
  els.queueSummary.textContent = `${pending} 张处理中 · ${done} 张等确认`;
  els.queueList.innerHTML = queueItems.map((item) => {
    const result = item.result || {};
    const lines = Array.isArray(result.lines) ? result.lines : [];
    const formatLine = (line) => `${line.type}${line.tier !== "" && line.tier != null ? ` ${line.tier}档` : ""}${line.value !== "" && line.value != null ? ` ${formatValue(Number(line.value))}%` : ""}`;
    const parsed = result.pieces
      ? PIECES.map((piece) => {
          const pieceLines = result.pieces[piece.key] || [];
          return `${piece.name}：${pieceLines.length ? pieceLines.map(formatLine).join("、") : "没认出"}`;
        }).join("；")
      : lines.length
        ? lines.map(formatLine).join("；")
        : "没认出词条，可以看原图手动填";
    const sameServer = characters.filter((c) => c.server === item.server);
    const characterOptions = ['<option value="">新建角色</option>']
      .concat(sameServer.map((c) =>
        `<option value="${escapeHtml(c.id)}" ${(item.selectedCharacterId ? item.selectedCharacterId === c.id : result.characterName === c.name) ? "selected" : ""}>${escapeHtml(c.name)}</option>`))
      .join("");
    const pieceOptions = [
      `<option value="" ${!(item.selectedPiece || result.piece) ? "selected" : ""}>没认出来，请手动选择</option>`,
      ...PIECES.map((piece) =>
        `<option value="${piece.key}" ${(item.selectedPiece || result.piece) === piece.key ? "selected" : ""}>${piece.name}</option>`)
    ].join("");
    return `<article class="queue-item" data-queue-id="${escapeHtml(item.id)}">
      <img src="${item.thumbnail}" alt="截图缩略图，点开看大图" data-view-image title="点开看大图">
      <div>
        <h3>${escapeHtml(item.fileName)} <span class="tag">${SERVERS[item.server]}</span></h3>
        <p>${queueStatusText(item)}${item.error ? `：${escapeHtml(item.error)}` : ""}</p>
        ${item.status === "processing" ? `<div class="progress"><i style="width:${Math.round((item.progress || 0) * 100)}%"></i></div>` : ""}
        ${item.status === "done" ? `
          <p class="parsed">认出：${escapeHtml(parsed)}</p>
          <p class="hint">认错了直接在下面改，改完再确认：</p>
          ${result.pieces
            ? PIECES.map((piece) => `
                <div class="queue-piece-edit"><strong>${piece.name}</strong>
                ${queueLineRows(piece.key, result.pieces[piece.key] || [])}</div>`).join("")
            : queueLineRows("single", lines)}
          ${result.characterName ? `<p>疑似角色：${escapeHtml(result.characterName)}</p>` : ""}
          ${(result.level || result.power) ? `<p>认出：${result.level ? `Lv${result.level}` : ""}${result.level && result.power ? " · " : ""}${result.power ? `战斗力 ${Number(result.power).toLocaleString()}` : ""}</p>` : ""}
          <div class="queue-controls">
            <label>存到哪个角色<select data-role="character">${characterOptions}</select></label>
            ${result.pieces
              ? "<label>四件装备已自动分好，确认后一起存</label>"
              : `<label>这是哪件装备<select data-role="piece">${pieceOptions}</select></label>`}
          </div>
          <details><summary>看识别原文</summary><pre>${escapeHtml(result.rawText || "")}</pre></details>
          <div class="queue-actions">
            <button type="button" class="primary" data-action="confirm">确认，存到这个角色</button>
            <button type="button" data-action="discard">不要了</button>
          </div>` : ""}
        ${item.status === "failed" ? `
          <div class="queue-actions">
            <button type="button" data-action="retry">再试一次</button>
            <button type="button" data-action="discard">不要了</button>
          </div>` : ""}
        ${item.status === "pending" ? `
          <div class="queue-actions"><button type="button" data-action="discard">取消这张</button></div>` : ""}
      </div>
    </article>`;
  }).join("");

  els.queueList.querySelectorAll("[data-queue-id]").forEach((card) => {
    const id = card.dataset.queueId;
    const item = queueItems.find((entry) => entry.id === id);
    card.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => handleQueueAction(id, button.dataset.action, card));
    });
    const characterSelect = card.querySelector('[data-role="character"]');
    if (characterSelect && item) {
      characterSelect.addEventListener("change", async () => {
        item.selectedCharacterId = characterSelect.value;
        await dbPut(item);
      });
    }
    const pieceSelect = card.querySelector('[data-role="piece"]');
    if (pieceSelect && item) {
      pieceSelect.addEventListener("change", async () => {
        item.selectedPiece = pieceSelect.value;
        await dbPut(item);
      });
    }
    card.querySelectorAll(".queue-line-row select, .queue-line-row input").forEach((field) => {
      field.addEventListener("change", async () => {
        if (!item?.result) return;
        if (item.result.pieces) {
          for (const piece of PIECES) item.result.pieces[piece.key] = readQueueLines(card, piece.key);
        } else {
          item.result.lines = readQueueLines(card, "single");
        }
        await dbPut(item);
      });
    });
    const thumb = card.querySelector("[data-view-image]");
    if (thumb && item) {
      thumb.addEventListener("click", () => showBigImage(item));
    }
  });
}

let bigImageUrl = "";
function showBigImage(item) {
  const dialog = document.querySelector("#imageDialog");
  const img = document.querySelector("#bigImage");
  if (bigImageUrl) URL.revokeObjectURL(bigImageUrl);
  bigImageUrl = item.blob ? URL.createObjectURL(item.blob) : item.thumbnail;
  img.src = bigImageUrl;
  dialog.showModal();
}
document.querySelector("#closeImageBtn")?.addEventListener("click", () => {
  document.querySelector("#imageDialog").close();
});
document.querySelector("#imageDialog")?.addEventListener("click", (event) => {
  if (event.target.id === "imageDialog") event.currentTarget.close();
});

async function handleQueueAction(id, action, card) {
  const item = queueItems.find((entry) => entry.id === id);
  if (!item) return;
  if (action === "discard") {
    await dbDelete(id);
    await refreshQueue();
    return;
  }
  if (action === "retry") {
    item.status = "pending";
    item.error = "";
    item.progress = 0;
    await dbPut(item);
    await refreshQueue();
    processQueue();
    return;
  }
  if (action === "confirm") {
    const characterId = card.querySelector('[data-role="character"]').value;
    let draft;
    if (characterId) {
      draft = structuredClone(characters.find((c) => c.id === characterId));
    } else {
      draft = emptyCharacter(item.result?.characterName || "", item.server);
    }
    if (item.result?.level) draft.level = item.result.level;
    if (item.result?.burst) draft.burst = item.result.burst;
    if (item.result?.coreLevel !== "" && item.result?.coreLevel != null) draft.coreLevel = item.result.coreLevel;
    if (item.result?.power) draft.power = item.result.power;
    if (item.result?.pieces) {
      for (const piece of PIECES) {
        draft.pieces[piece.key].lines = readQueueLines(card, piece.key);
      }
    } else {
      const pieceKey = card.querySelector('[data-role="piece"]').value;
      if (!PIECES.some((piece) => piece.key === pieceKey)) {
        showToast("还没判断出装备部位，请先手动选择头、身、手或脚。");
        return;
      }
      draft.pieces[pieceKey].lines = readQueueLines(card, "single");
    }
    const saved = normalizeCharacter(draft);
    if (characterId) {
      characters = characters.map((item) => item.id === characterId ? saved : item);
    } else {
      characters.unshift(saved);
    }
    activeServer = saved.server;
    safeStorage.set(SERVER_KEY, activeServer);
    saveCharacters(`${saved.name} 的装备存好了`);
    await dbDelete(id);
    await refreshQueue();
  }
}

async function makeThumbnail(file) {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, 240 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}

async function addScreenshots(files) {
  const images = [...files].filter((file) => file.type.startsWith("image/"));
  if (!images.length) {
    showToast("没选到图片，再试试");
    return;
  }
  for (const file of images) {
    const item = {
      id: makeId(),
      fileName: file.name || "截图",
      server: defaultServer(),
      status: "pending",
      progress: 0,
      createdAt: new Date().toISOString(),
      blob: file,
      thumbnail: await makeThumbnail(file).catch(() => ""),
      result: null,
      error: "",
    };
    await dbPut(item);
  }
  await refreshQueue();
  showToast(`收到 ${images.length} 张，开始排队识别`);
  processQueue();
}

async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch { /* 不支持就算了 */ }
}

async function processQueue() {
  if (processingQueue) return;
  processingQueue = true;
  await requestWakeLock();
  try {
    for (;;) {
      await refreshQueue();
      const next = queueItems.find((item) => item.status === "pending");
      if (!next) break;
      next.status = "processing";
      next.progress = 0;
      next.error = "";
      await dbPut(next);
      renderQueue();
      try {
        next.result = settings.mode === "ai" && settings.apiKey && settings.model
          ? await recognizeWithAi(next)
          : await recognizeLocally(next);
        next.status = "done";
        next.progress = 1;
      } catch (error) {
        next.status = "failed";
        next.error = friendlyError(error);
      }
      await dbPut(next);
      renderQueue();
    }
  } finally {
    processingQueue = false;
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    await refreshQueue();
    if (queueItems.some((item) => item.status === "done")) {
      showToast("有截图识别完了，等你确认");
    }
  }
}

function friendlyError(error) {
  const message = String(error?.message || error || "");
  if (/fetch|network|load/i.test(message)) return "联网下载识别包或调用 AI 失败，检查网络再试";
  return message.slice(0, 120) || "不知道哪里出错了";
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("识别包下载失败"));
    document.head.appendChild(script);
  });
}

async function recognizeLocally(item) {
  if (!window.Tesseract) {
    await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
  }
  const langs = item.server === "global" ? ["chi_tra", "eng"] : ["chi_sim", "eng"];
  if (!ocrWorker || ocrWorker.__langs !== langs.join("+")) {
    if (ocrWorker) await ocrWorker.terminate().catch(() => {});
    ocrWorker = await window.Tesseract.createWorker(langs, 1, {
      logger: (message) => {
        if (message.status === "recognizing text") {
          item.progress = message.progress || 0;
          renderQueue();
        }
      },
    });
    ocrWorker.__langs = langs.join("+");
  }
  const prepared = await prepareForOcr(item.blob).catch(() => item.blob);
  const { data } = await ocrWorker.recognize(prepared);
  const rawText = data.text || "";
  if (!rawText.trim()) {
    throw new Error("本地识别没有读到文字。请换清晰原图，或在识别设置中使用支持图片输入的 AI。");
  }
  const page = parseEquipmentPage(rawText);
  return {
    characterName: page?.characterName || "",
    ...parseLevelPower(rawText),
    ...parseBurstCore(rawText),
    piece: guessPiece(rawText),
    pieces: page?.pieces || null,
    lines: page ? Object.values(page.pieces).flat() : parseLinesFromText(rawText),
    rawText,
    source: "local",
  };
}

// 识别前先把图放大、提对比度、锐化：游戏字体花，小字直接认全是糊的，放大以后数值准很多
async function prepareForOcr(blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(3, Math.max(1, 2400 / bitmap.width));
  if (scale <= 1.05) { bitmap.close(); return blob; }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  try { ctx.filter = "contrast(1.15) saturate(1.1)"; } catch { /* 老浏览器不支持就算了 */ }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((out) => resolve(out || blob), "image/jpeg", 0.95));
}

async function blobToDataUrl(blob, maxWidth = 1600) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}

async function recognizeWithAi(item) {
  const imageUrl = await blobToDataUrl(item.blob);
  const base = settings.baseUrl.replace(/\/$/, "");
  const prompt = [
    "这是游戏《胜利女神：妮姬》的一张装备截图。请只输出 JSON，不要解释。",
    '格式：{"characterName":"角色名或空字符串","level":等级数字或null,"power":战斗力数字或null,"burst":"爆裂阶段 I/II/III 或空字符串","coreLevel":核心强化等级数字或null,"piece":"head/arm/body/leg 之一或空字符串","lines":[{"type":"词条种类","tier":档位数字或null,"value":数值百分比数字或null}],"pieces":{"head":[],"body":[],"arm":[],"leg":[]},"rawText":"截图里和词条有关的原文"}。如果截图里有四件装备，就把每件的词条分别填进 pieces，顺序按头、甲、手、鞋判断；只有一件时 pieces 留空数组，词条填 lines。',
    `词条种类只能从这些里选：${LINE_TYPES.join("、")}。`,
    "看不清就留空，不要编。最多 3 条词条。",
  ].join("\n");
  const response = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageUrl } },
        ],
      }],
    }),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 160);
    throw new Error(`AI 接口返回 ${response.status}：${detail || "检查地址、模型名和 Key"}`);
  }
  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content || "";
  const jsonText = text.match(/\{[\s\S]*\}/)?.[0];
  if (!jsonText) throw new Error("AI 没按格式回复");
  const parsed = JSON.parse(jsonText);
  const aiPieces = parsed.pieces && PIECES.some((p) => Array.isArray(parsed.pieces[p.key]) && parsed.pieces[p.key].length)
    ? Object.fromEntries(PIECES.map((p) => [p.key,
        (Array.isArray(parsed.pieces[p.key]) ? parsed.pieces[p.key] : []).slice(0, 3)
          .map(normalizeLine).filter(Boolean)]))
    : null;
  return {
    characterName: String(parsed.characterName || ""),
    level: clampNumber(parsed.level, 1, 999, ""),
    burst: ["I", "II", "III"].includes(parsed.burst) ? parsed.burst : "",
    coreLevel: clampNumber(parsed.coreLevel, 0, 99, ""),
    power: clampNumber(parsed.power, 0, 99999999, ""),
    piece: PIECES.some((p) => p.key === parsed.piece) ? parsed.piece : guessPiece(text),
    pieces: aiPieces,
    lines: aiPieces
      ? Object.values(aiPieces).flat()
      : (Array.isArray(parsed.lines) ? parsed.lines : []).slice(0, 3)
          .map(normalizeLine).filter(Boolean),
    rawText: String(parsed.rawText || text),
    source: "ai",
  };
}

function parseBurstCore(text) {
  const compact = text.replace(/\s+/g, "");
  const core = compact.match(/(?:核心强化|核心|CORE)[^0-9]{0,8}([0-9]{1,2})/i)?.[1];
  const burst = compact.match(/爆裂[^IV]{0,4}(III|II|I)(?![IV])/)?.[1]
    || compact.match(/BURST[^IV]{0,4}(III|II|I)(?![IV])/i)?.[1];
  return { burst: burst || "", coreLevel: core ? Number(core) : "" };
}
function parseLevelPower(text) {
  const compact = text.replace(/\s+/g, "");
  const level = compact.match(/Lv\.?([0-9]{1,3})/i)?.[1];
  const power = compact.match(/(?:POWER|戰鬥力|战斗力|戰力|战力)[^0-9]{0,6}([0-9]{4,})/i)?.[1];
  return {
    level: level ? Number(level) : "",
    power: power ? Number(power) : "",
  };
}

function guessPiece(text) {
  const lower = text.toLowerCase();
  if (/头盔|头部|helmet|head/.test(lower)) return "head";
  if (/手套|手部|gloves|arm/.test(lower)) return "arm";
  if (/胸甲|躯干|身体|body|armor/.test(lower)) return "body";
  if (/鞋|腿部|脚部|boots|leg/.test(lower)) return "leg";
  // 不确定时留空，交给用户选择，不能把未知装备默认为头部。
  return "";
}

function classifyLineWindow(windowText) {
  const t = windowText;
  if (/代[碼码]|伙碼|代码/.test(t)) return "优越代码伤害";
  if (/蓄力/.test(t)) return /速度|速/.test(t) ? "蓄力速度" : "蓄力伤害";
  if (/[裝装][彈弹]/.test(t)) return "最大装弹数";
  if (/命中/.test(t)) return "命中率";
  if (/生命/.test(t)) return "最大生命值";
  if (/[暴][擊击][率]|[擊击]率/.test(t)) return "暴击率";
  if (/[擊击][傷伤]害|暴[擊击]/.test(t)) return "暴击伤害";
  if (/攻[擊击]|攻擊|攻击|歡擊|擊為|擊力/.test(t)) return "攻击力";
  if (/防[禦御]|防御/.test(t)) return "防御力";
  return "其他";
}

function parseLinesFromText(text) {
  const compact = text.replace(/\s+/g, "");
  const lines = [];
  // 游戏字体很花，认字经常糊。词条后面都跟着百分比数值，
  // 就以数值为锚，看它前面几个字最像哪种词条；实在认不出的先记「其他」，确认时改。
  for (const match of compact.matchAll(/(\d+(?:\.\d+)?)%/g)) {
    const windowText = compact.slice(Math.max(0, match.index - 16), match.index);
    lines.push({ type: classifyLineWindow(windowText), tier: "", value: Number(match[1]) });
  }
  if (lines.length) return lines.slice(0, 12);
  // 没有百分比时，再按词条名精确找一遍
  const lower = compact.toLowerCase();
  const found = [];
  for (const [type, aliases] of LINE_ALIASES) {
    for (const alias of aliases) {
      let from = 0;
      for (;;) {
        const index = lower.indexOf(alias.toLowerCase(), from);
        if (index < 0) break;
        found.push({ type, tier: "", value: "", index, length: alias.length });
        from = index + alias.length;
      }
    }
  }
  const accepted = [];
  for (const line of [...found].sort((a, b) => b.length - a.length)) {
    const overlaps = accepted.some((other) =>
      line.index < other.index + other.length && other.index < line.index + line.length);
    if (!overlaps) accepted.push(line);
  }
  return accepted.sort((a, b) => a.index - b.index)
    .slice(0, 12).map(({ type, tier, value }) => ({ type, tier, value }));
}

// 社区装备页整页截图：一张图里四件装备都在，顺序是头、甲、手、鞋。
// 每件都有「改造装备效果」这一块，照着它把四件拆开，顶部的总汇数值不重复算。
// 标记字也经常被认糊，所以用宽松的认法。
function parseEquipmentPage(rawText) {
  const text = rawText.replace(/\s+/g, "");
  const marker = /[裝獎装][備备][效]|效果[數系数值][值什將将]|改造[裝装][備备]/g;
  const starts = [];
  for (const match of text.matchAll(marker)) {
    if (!starts.length || match.index - starts[starts.length - 1] > 30) starts.push(match.index);
  }
  if (starts.length < 2) return null;
  const order = ["head", "body", "arm", "leg"];
  const pieces = { head: [], arm: [], body: [], leg: [] };
  starts.slice(0, 4).forEach((start, index) => {
    const end = starts[index + 1] ?? text.length;
    pieces[order[index]] = parseLinesFromText(text.slice(start, end)).slice(0, 3);
  });
  if (!Object.values(pieces).some((lines) => lines.length)) return null;
  const firstLines = rawText.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const characterName = firstLines.find((line) =>
    line.length >= 2 && line.length <= 8 && !/[0-9%<>]/.test(line) &&
    !/裝備|装备|技能|收藏|魔方|體力|体力|攻擊|攻击|防禦|防御/.test(line)) || "";
  return { characterName, pieces };
}

async function loadBitmap(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
function syncPortraitPreview() {
  els.portraitPreview.hidden = !editorPortrait;
  if (editorPortrait) els.portraitImg.src = editorPortrait;
}
els.portraitInput?.addEventListener("change", async () => {
  const file = els.portraitInput.files[0];
  els.portraitInput.value = "";
  if (!file) return;
  try {
    const bitmap = await loadBitmap(file);
    const scale = Math.min(1, 700 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    editorPortrait = canvas.toDataURL("image/jpeg", 0.82);
    syncPortraitPreview();
  } catch {
    showToast("这张图浏览器读不了（多半是 HEIC 格式），先截图或转成 JPG 再选");
  }
});
els.dialog?.addEventListener("click", (event) => {
  const button = event.target.closest("#removePortraitBtn");
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  editorPortrait = "";
  syncPortraitPreview();
}, true);

/* ---------- 事件 ---------- */

document.querySelectorAll("[data-server-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    activeServer = button.dataset.serverTab;
    safeStorage.set(SERVER_KEY, activeServer);
    render();
  });
});

els.screenshotInput?.addEventListener("change", () => {
  addScreenshots(els.screenshotInput.files);
  els.screenshotInput.value = "";
});
["dragenter", "dragover"].forEach((name) =>
  els.uploadCard?.addEventListener(name, (event) => {
    event.preventDefault();
    els.uploadCard.classList.add("dragging");
  }));
["dragleave", "drop"].forEach((name) =>
  els.uploadCard?.addEventListener(name, (event) => {
    event.preventDefault();
    els.uploadCard.classList.remove("dragging");
  }));
els.uploadCard?.addEventListener("drop", (event) => addScreenshots(event.dataTransfer.files));
document.addEventListener("paste", (event) => {
  const files = [...(event.clipboardData?.files || [])];
  if (files.length) addScreenshots(files);
});

els.form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const character = readEditor();
  if (!character) return;
  if (editingId) {
    characters = characters.map((item) => item.id === editingId ? character : item);
  } else {
    characters.unshift(character);
  }
  activeServer = character.server;
  safeStorage.set(SERVER_KEY, activeServer);
  els.dialog.close();
  saveCharacters("保存好了");
  if (pendingImportQueueId) {
    await dbDelete(pendingImportQueueId);
    pendingImportQueueId = null;
    await refreshQueue();
  }
});

document.querySelector("#addCharacterBtn")?.addEventListener("click", () => openEditor());
document.querySelector("#emptyAddBtn")?.addEventListener("click", () => openEditor());
document.querySelector("#closeEditorBtn")?.addEventListener("click", () => els.dialog.close());
document.querySelector("#cancelEditorBtn")?.addEventListener("click", () => els.dialog.close());
els.search?.addEventListener("input", render);
els.sort?.addEventListener("change", render);
document.querySelectorAll(".burst-btn[data-burst]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeFilters.burst = activeFilters.burst === btn.dataset.burst ? "" : btn.dataset.burst;
    document.querySelectorAll(".burst-btn[data-burst]").forEach((b) =>
      b.classList.toggle("active", b.dataset.burst === activeFilters.burst));
    render();
  });
});
document.querySelector("#favFilterBtn")?.addEventListener("click", (event) => {
  activeFilters.favorite = !activeFilters.favorite;
  event.currentTarget.classList.toggle("active", activeFilters.favorite);
  render();
});
document.querySelector("#filterToggleBtn")?.addEventListener("click", () => {
  els.filterPanel.hidden = !els.filterPanel.hidden;
});
function buildFilterPanel() {
  els.filterPanel.innerHTML = FILTER_GROUPS.map(([title, field, options]) => `
    <h3>${title}</h3>
    <div class="filter-chips">
      ${options.map((option) => `
        <button type="button" class="filter-chip" data-field="${field}" data-value="${option}">${option}</button>`).join("")}
    </div>`).join("");
  els.filterPanel.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const { field, value } = chip.dataset;
      activeFilters[field] = activeFilters[field] === value ? "" : value;
      els.filterPanel.querySelectorAll(`.filter-chip[data-field="${field}"]`).forEach((c) =>
        c.classList.toggle("active", c.dataset.value === activeFilters[field]));
      render();
    });
  });
}
try { buildFilterPanel(); } catch (e) { console.warn(e); }

els.deleteBtn?.addEventListener("click", () => {
  const character = characters.find((item) => item.id === editingId);
  if (!character || !confirm(`确定删除 ${character.name} 吗？删了就没了，备份里还有的话可以导入回来。`)) return;
  characters = characters.filter((item) => item.id !== editingId);
  els.dialog.close();
  saveCharacters("已删除");
});

document.querySelector("#sampleBtn")?.addEventListener("click", () => {
  const server = defaultServer();
  if (characters.some((item) => item.name === "示例角色" && item.server === server)) {
    showToast("这个分区已经有示例角色了");
    return;
  }
  const sample = emptyCharacter("示例角色", server);
  sample.desiredTypes = ["攻击力", "优越代码伤害", "最大装弹数"];
  sample.note = "这是示例，看懂以后可以删掉。";
  sample.pieces.head.lines = [
    { type: "攻击力", tier: 11, value: 11.81 },
    { type: "优越代码伤害", tier: 9, value: 19.37 },
  ];
  sample.pieces.arm.lines = [
    { type: "最大装弹数", tier: 12, value: 68.93 },
    { type: "暴击率", tier: 8, value: 4.77 },
  ];
  sample.pieces.body.lines = [
    { type: "攻击力", tier: 10, value: 10.72 },
    { type: "防御力", tier: 7, value: 9.54 },
  ];
  sample.pieces.leg.lines = [{ type: "优越代码伤害", tier: 11, value: 23.56 }];
  characters.unshift(sample);
  saveCharacters("示例载入好了");
});

document.querySelector("#exportBtn")?.addEventListener("click", async () => {
  const backup = {
    app: "wo-de-zhuang-bei-ku",
    version: "0.23.0",
    exportedAt: new Date().toISOString(),
    characters,
  };
  const fileName = `我的装备库备份-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  // 手机上优先弹出分享菜单，她可以自己选存到哪个文件夹，或者发给自己
  const file = new File([blob], fileName, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "我的装备库备份" });
      showToast("备份发出去了，存好以后导入选这个文件就行");
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`备份已下载，文件名：${fileName}，一般在手机的 Download 文件夹里`);
});

els.importInput?.addEventListener("change", async () => {
  const file = els.importInput.files[0];
  els.importInput.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const imported = (Array.isArray(parsed) ? parsed : parsed.characters || [])
      .map(normalizeCharacter).filter(Boolean);
    if (!imported.length) throw new Error("empty");
    if (!confirm(`导入 ${imported.length} 个角色，会覆盖现在的数据。确定吗？`)) return;
    characters = imported;
    saveCharacters("导入好了");
  } catch {
    showToast("这个备份文件读不了，换一个试试");
  }
});

/* ---------- 识别设置 ---------- */

const AI_PRESETS = {
  deepseek: { baseUrl: "https://api.deepseek.com", model: "deepseek-flash" },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "" },
};
els.aiPreset?.addEventListener("change", () => {
  const preset = AI_PRESETS[els.aiPreset.value];
  if (preset) {
    els.aiBaseUrl.value = preset.baseUrl;
    if (preset.model) els.aiModel.value = preset.model;
  }
});

function syncSettingsForm() {
  const model = String(settings.model || "").trim();
  const baseUrl = String(settings.baseUrl || "").trim().toLowerCase();
  // 优先按模型名识别服务商，避免出现 DeepSeek 模型却请求 Gemini 地址的组合。
  const presetName = /^deepseek-/i.test(model) ? "deepseek"
    : /^gemini-/i.test(model) ? "gemini"
    : baseUrl.includes("api.deepseek.com") ? "deepseek"
    : baseUrl.includes("generativelanguage.googleapis.com") ? "gemini"
    : "custom";
  els.aiPreset.value = presetName;
  if (presetName !== "custom") {
    const preset = AI_PRESETS[presetName];
    if (!settings.model) settings.model = preset.model;
    const mismatchedEndpoint = presetName === "deepseek"
      ? baseUrl.includes("generativelanguage.googleapis.com")
      : baseUrl.includes("api.deepseek.com");
    if (!settings.baseUrl || mismatchedEndpoint) settings.baseUrl = preset.baseUrl;
  }
  els.recognitionMode.value = settings.mode;
  els.aiBaseUrl.value = settings.baseUrl;
  els.aiModel.value = settings.model;
  els.aiApiKey.value = settings.apiKey;
  els.aiSettings.hidden = settings.mode !== "ai";
}
document.querySelector("#settingsBtn")?.addEventListener("click", () => {
  syncSettingsForm();
  els.settingsDialog.showModal();
});
els.recognitionMode?.addEventListener("change", () => {
  els.aiSettings.hidden = els.recognitionMode.value !== "ai";
});
document.querySelector("#closeSettingsBtn")?.addEventListener("click", () => els.settingsDialog.close());
document.querySelector("#cancelSettingsBtn")?.addEventListener("click", () => els.settingsDialog.close());
document.querySelector("#clearKeyBtn")?.addEventListener("click", () => {
  els.aiApiKey.value = "";
  settings.apiKey = "";
  const stored = safeStorage.set(SETTINGS_KEY, JSON.stringify(settings));
  showToast(stored ? "Key 已清除" : "Key 已在当前页面清空，但浏览器未能保存更改");
});
els.settingsForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const nextSettings = {
    mode: els.recognitionMode.value,
    baseUrl: els.aiBaseUrl.value.trim().replace(/\/$/, "") || "https://api.deepseek.com",
    model: els.aiModel.value.trim(),
    apiKey: els.aiApiKey.value.trim(),
  };
  try {
    const parsedUrl = new URL(nextSettings.baseUrl);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("invalid protocol");
  } catch {
    showToast("接口地址格式不正确，请填写完整的 https:// 地址");
    return;
  }
  const endpoint = nextSettings.baseUrl.toLowerCase();
  if (/^deepseek-/i.test(nextSettings.model) && endpoint.includes("generativelanguage.googleapis.com")) {
    showToast("模型名是 DeepSeek，但接口地址是 Gemini。请选择 DeepSeek 预设，或改成对应的 Gemini 模型名。");
    return;
  }
  if (/^gemini-/i.test(nextSettings.model) && endpoint.includes("api.deepseek.com")) {
    showToast("模型名是 Gemini，但接口地址是 DeepSeek。请选择 Gemini 预设，或改成对应的 DeepSeek 模型名。");
    return;
  }
  settings = nextSettings;
  const stored = safeStorage.set(SETTINGS_KEY, JSON.stringify(settings));
  els.settingsDialog.close();
  if (!stored) {
    showToast("设置本次仅在页面内生效，浏览器未能保存。请检查存储空间。");
  } else {
    showToast(settings.mode === "ai" && (!settings.apiKey || !settings.model)
      ? "设置保存了，但 AI 识别还缺模型名或 Key"
      : "设置保存好了");
  }
});

/* ---------- 网页版：加到桌面、离线打开 ---------- */

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  els.installBtn.hidden = false;
});
els.installBtn?.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  els.installBtn.hidden = true;
});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) processQueue();
});

try { render(); } catch (e) { console.warn(e); }
refreshQueue().catch(() => {}).then(() => {
  // 上次关页面时识别到一半的，重新排队接着处理
  const stuck = queueItems.filter((item) => item.status === "processing");
  Promise.all(stuck.map((item) => {
    item.status = "pending";
    item.progress = 0;
    return dbPut(item);
  })).then(() => processQueue());
}).catch(() => showToast("截图队列读不了，手动录入还能用"));


/* ---------- 外观设置 ---------- */
const APPEARANCE_KEY = "wo-de-zhuang-bei-ku-appearance";
const defaultAppearance = { color: "#2f7fb8", mode: "light", bg: "", blur: 0, frost: 40, fontSize: 100, uiSize: 100 };
let savedAppearance = { ...defaultAppearance };
try {
  savedAppearance = { ...defaultAppearance, ...JSON.parse(safeStorage.get(APPEARANCE_KEY) || "{}") };
} catch { /* 读不了就用默认 */ }
let draftAppearance = { ...savedAppearance };

function applyAppearance(appearance) {
  document.body.dataset.theme = appearance.mode;
  document.documentElement.style.setProperty("--blue", appearance.color);
  document.documentElement.style.setProperty("--bg-image",
    appearance.bg ? `url("${appearance.bg}")` : "none");
  document.documentElement.style.setProperty("--bg-blur", appearance.blur);
  document.documentElement.style.setProperty("--bg-frost", appearance.bg ? appearance.frost : 100);
  document.documentElement.style.fontSize = `${(appearance.fontSize || 100) / 100 * 16}px`;
  document.documentElement.style.setProperty("--ui-scale", (appearance.uiSize || 100) / 100);
}
applyAppearance(savedAppearance);

const appearanceEls = {
  dialog: document.querySelector("#appearanceDialog"),
  color: document.querySelector("#themeColorInput"),
  mode: document.querySelector("#themeModeInput"),
  bg: document.querySelector("#bgInput"),
  blurRange: document.querySelector("#bgBlurRange"),
  blurNumber: document.querySelector("#bgBlurNumber"),
  frostRange: document.querySelector("#bgFrostRange"),
  frostNumber: document.querySelector("#bgFrostNumber"),
  fontRange: document.querySelector("#fontSizeRange"),
  fontNumber: document.querySelector("#fontSizeNumber"),
  uiRange: document.querySelector("#uiSizeRange"),
  uiNumber: document.querySelector("#uiSizeNumber"),
};
function syncAppearanceInputs() {
  appearanceEls.color.value = draftAppearance.color;
  appearanceEls.mode.value = draftAppearance.mode;
  appearanceEls.blurRange.value = draftAppearance.blur;
  appearanceEls.blurNumber.value = draftAppearance.blur;
  appearanceEls.frostRange.value = draftAppearance.frost;
  appearanceEls.frostNumber.value = draftAppearance.frost;
  appearanceEls.fontRange.value = draftAppearance.fontSize || 100;
  appearanceEls.fontNumber.value = draftAppearance.fontSize || 100;
  appearanceEls.uiRange.value = draftAppearance.uiSize || 100;
  appearanceEls.uiNumber.value = draftAppearance.uiSize || 100;
}
window.__openAppearance = () => {
  draftAppearance = { ...savedAppearance };
  syncAppearanceInputs();
  appearanceEls.dialog.showModal();
};
document.querySelector("#appearanceBtn")?.addEventListener("click", window.__openAppearance);
document.querySelector("#closeAppearanceBtn")?.addEventListener("click", () => {
  applyAppearance(savedAppearance);
  appearanceEls.dialog.close();
});
appearanceEls.color?.addEventListener("input", () => {
  draftAppearance.color = appearanceEls.color.value;
  applyAppearance(draftAppearance);
});
appearanceEls.mode?.addEventListener("change", () => {
  draftAppearance.mode = appearanceEls.mode.value;
  applyAppearance(draftAppearance);
});
for (const [range, number, field, min, max] of [
  [appearanceEls.blurRange, appearanceEls.blurNumber, "blur", 0, 100],
  [appearanceEls.frostRange, appearanceEls.frostNumber, "frost", 0, 100],
  [appearanceEls.fontRange, appearanceEls.fontNumber, "fontSize", 70, 140],
  [appearanceEls.uiRange, appearanceEls.uiNumber, "uiSize", 70, 140],
]) {
  const sync = (value) => {
    draftAppearance[field] = Math.min(max, Math.max(min, Number(value) || min));
    range.value = draftAppearance[field];
    number.value = draftAppearance[field];
    applyAppearance(draftAppearance);
  };
  range.addEventListener("input", () => sync(range.value));
  number.addEventListener("input", () => sync(number.value));
}
appearanceEls.bg?.addEventListener("change", async () => {
  const file = appearanceEls.bg.files[0];
  appearanceEls.bg.value = "";
  if (!file) return;
  try {
    const bitmap = await loadBitmap(file);
    const scale = Math.min(1, 1200 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    draftAppearance.bg = canvas.toDataURL("image/jpeg", 0.82);
    applyAppearance(draftAppearance);
  } catch {
    showToast("这张图浏览器读不了（多半是 HEIC 格式），先截图或转成 JPG 再选");
  }
});
document.querySelector("#removeBgBtn")?.addEventListener("click", () => {
  draftAppearance.bg = "";
  applyAppearance(draftAppearance);
});
document.querySelector("#saveAppearanceBtn")?.addEventListener("click", () => {
  savedAppearance = { ...draftAppearance };
  const stored = safeStorage.set(APPEARANCE_KEY, JSON.stringify(savedAppearance));
  showToast(stored ? "设置保存好了" : "浏览器存储空间不足，外观设置未能保存；请换小一点的背景图");
  appearanceEls.dialog.close();
});


/* ---------- 角色页识别：只认字，不动立绘 ---------- */
document.querySelector("#characterPageInput")?.addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  showToast("正在识别角色页，稍等一下");
  try {
    const item = { blob: file, server: els.server.value };
    const result = settings.mode === "ai" && settings.apiKey && settings.model
      ? await recognizeWithAi(item)
      : await recognizeLocally(item);
    if (result.characterName) els.name.value = result.characterName;
    if (result.level) els.level.value = result.level;
    if (result.power) els.power.value = result.power;
    if (result.burst) els.burstInput.value = result.burst;
    if (result.coreLevel !== "" && result.coreLevel != null) els.coreInput.value = result.coreLevel;
    showToast("识别完了，检查一下对不对再保存");
  } catch {
    showToast("角色页没识别出来，换一张清楚点的截图试试");
  }
});
