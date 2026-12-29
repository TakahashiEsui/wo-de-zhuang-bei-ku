"use strict";

const STORAGE_KEY = "wo-de-zhuang-bei-ku.v1";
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

const els = {
  list: document.querySelector("#characterList"),
  empty: document.querySelector("#emptyState"),
  search: document.querySelector("#searchInput"),
  dialog: document.querySelector("#editorDialog"),
  form: document.querySelector("#editorForm"),
  editorTitle: document.querySelector("#editorTitle"),
  name: document.querySelector("#nameInput"),
  note: document.querySelector("#noteInput"),
  desired: document.querySelector("#desiredTypes"),
  piecesEditor: document.querySelector("#piecesEditor"),
  deleteBtn: document.querySelector("#deleteCharacterBtn"),
  toast: document.querySelector("#toast"),
  importInput: document.querySelector("#importInput"),
};

let characters = loadCharacters();
let editingId = null;
let toastTimer = null;

function emptyPiece() {
  return { lines: [] };
}

function emptyCharacter(name = "") {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    name,
    note: "",
    desiredTypes: [],
    pieces: Object.fromEntries(PIECES.map((piece) => [piece.key, emptyPiece()])),
    updatedAt: new Date().toISOString(),
  };
}

function normalizeCharacter(raw) {
  const base = emptyCharacter(String(raw?.name || "").trim());
  if (!base.name) return null;
  base.id = String(raw.id || base.id);
  base.note = String(raw.note || "");
  base.desiredTypes = Array.isArray(raw.desiredTypes)
    ? raw.desiredTypes.filter((type) => LINE_TYPES.includes(type))
    : [];
  base.updatedAt = String(raw.updatedAt || base.updatedAt);
  for (const piece of PIECES) {
    const lines = raw?.pieces?.[piece.key]?.lines;
    base.pieces[piece.key].lines = Array.isArray(lines)
      ? lines.slice(0, 3).map((line) => ({
          type: LINE_TYPES.includes(line.type) ? line.type : "其他",
          tier: clampNumber(line.tier, 1, 15, ""),
          value: clampNumber(line.value, 0, 999, ""),
        })).filter((line) => line.type)
      : [];
  }
  return base;
}

function clampNumber(value, min, max, fallback) {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function loadCharacters() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(normalizeCharacter).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveCharacters(message) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(characters));
  render();
  if (message) showToast(message);
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function allLines(character) {
  return PIECES.flatMap((piece) =>
    character.pieces[piece.key].lines.map((line) => ({ ...line, piece: piece.key }))
  );
}

function summarize(character) {
  const lines = allLines(character);
  const byType = new Map();
  for (const line of lines) {
    const item = byType.get(line.type) || { type: line.type, count: 0, total: 0, hasValue: false };
    item.count += 1;
    if (line.value !== "") {
      item.total += Number(line.value);
      item.hasValue = true;
    }
    byType.set(line.type, item);
  }

  const desired = new Set(character.desiredTypes);
  const pieceScores = PIECES.map((piece) => {
    const pieceLines = character.pieces[piece.key].lines;
    const desiredHits = pieceLines.filter((line) => desired.has(line.type)).length;
    const tierTotal = pieceLines.reduce((sum, line) => sum + (Number(line.tier) || 0), 0);
    return { ...piece, count: pieceLines.length, desiredHits, tierTotal };
  });
  const weakest = [...pieceScores].sort((a, b) =>
    a.desiredHits - b.desiredHits || a.count - b.count || a.tierTotal - b.tierTotal
  )[0];

  return {
    lines,
    byType: [...byType.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type, "zh-CN")),
    desiredHits: lines.filter((line) => desired.has(line.type)).length,
    weakest,
    pieceScores,
  };
}

function formatValue(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function render() {
  const keyword = els.search.value.trim().toLowerCase();
  const visible = characters.filter((character) => character.name.toLowerCase().includes(keyword));
  els.empty.hidden = characters.length !== 0;
  els.list.innerHTML = visible.map(renderCharacter).join("");
  if (characters.length && !visible.length) {
    els.list.innerHTML = '<section class="empty"><h2>没搜到这个角色</h2><p>换个名字试试。</p></section>';
  }
  els.list.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => openEditor(button.dataset.edit));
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
    <div class="character-head">
      <div>
        <h2>${escapeHtml(character.name)}</h2>
        <p>${escapeHtml(desiredText)} · 共 ${summary.lines.length}/12 条</p>
      </div>
      <button type="button" data-edit="${escapeHtml(character.id)}">编辑</button>
    </div>
    <div class="summary-grid">${summaryItems}</div>
    <div class="pieces">${pieces}</div>
    ${character.note ? `<p class="note">备注：${escapeHtml(character.note)}</p>` : ""}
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

function openEditor(id = null) {
  const character = id ? characters.find((item) => item.id === id) : emptyCharacter();
  if (!character) return;
  editingId = id;
  els.editorTitle.textContent = id ? `编辑 ${character.name}` : "添加角色";
  els.name.value = character.name;
  els.note.value = character.note;
  els.deleteBtn.hidden = !id;
  buildDesiredEditor(character.desiredTypes);
  buildPiecesEditor(character);
  els.dialog.showModal();
  els.name.focus();
}

function readEditor() {
  const character = editingId
    ? structuredClone(characters.find((item) => item.id === editingId))
    : emptyCharacter();
  character.name = els.name.value.trim();
  character.note = els.note.value.trim();
  character.desiredTypes = [...els.desired.querySelectorAll("input:checked")].map((input) => input.value);
  character.updatedAt = new Date().toISOString();

  for (const piece of PIECES) {
    const rows = els.piecesEditor.querySelectorAll(`[data-piece="${piece.key}"]`);
    character.pieces[piece.key].lines = [...rows].map((row) => ({
      type: row.querySelector('[data-field="type"]').value,
      tier: clampNumber(row.querySelector('[data-field="tier"]').value, 1, 15, ""),
      value: clampNumber(row.querySelector('[data-field="value"]').value, 0, 999, ""),
    })).filter((line) => line.type);
  }
  return normalizeCharacter(character);
}

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const character = readEditor();
  if (!character) return;
  if (editingId) {
    characters = characters.map((item) => item.id === editingId ? character : item);
  } else {
    characters.unshift(character);
  }
  els.dialog.close();
  saveCharacters("保存好了");
});

document.querySelector("#addCharacterBtn").addEventListener("click", () => openEditor());
document.querySelector("#emptyAddBtn").addEventListener("click", () => openEditor());
document.querySelector("#closeEditorBtn").addEventListener("click", () => els.dialog.close());
document.querySelector("#cancelEditorBtn").addEventListener("click", () => els.dialog.close());
els.search.addEventListener("input", render);

els.deleteBtn.addEventListener("click", () => {
  const character = characters.find((item) => item.id === editingId);
  if (!character || !confirm(`确定删除 ${character.name} 吗？删了就没了，备份里还有的话可以导入回来。`)) return;
  characters = characters.filter((item) => item.id !== editingId);
  els.dialog.close();
  saveCharacters("已删除");
});

document.querySelector("#sampleBtn").addEventListener("click", () => {
  if (characters.some((item) => item.name === "示例角色")) {
    showToast("示例角色已经在了");
    return;
  }
  const sample = emptyCharacter("示例角色");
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
  sample.pieces.leg.lines = [
    { type: "优越代码伤害", tier: 11, value: 23.56 },
  ];
  characters.unshift(sample);
  saveCharacters("示例载入好了");
});

document.querySelector("#exportBtn").addEventListener("click", () => {
  const backup = {
    app: "wo-de-zhuang-bei-ku",
    version: "0.1.0",
    exportedAt: new Date().toISOString(),
    characters,
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `wo-de-zhuang-bei-ku-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("备份导出好了");
});

els.importInput.addEventListener("change", async () => {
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

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

render();
