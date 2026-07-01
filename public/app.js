import concepts from "./data/concepts.js";
import scriptures from "./data/scriptures.js";
import figures from "./data/figures.js";

// === State ===
let providers = [];
let currentProvider = localStorage.getItem("buddha-provider") || "";
let apiKeys = JSON.parse(localStorage.getItem("buddha-api-keys") || "{}");
let customEndpoints = JSON.parse(localStorage.getItem("buddha-endpoints") || "{}");
let customModels = JSON.parse(localStorage.getItem("buddha-models") || "{}");
let activeTab = "concepts";
let currentDetail = null;

const allData = { concepts, scriptures, figures };

// === DOM ===
const $ = (s) => document.querySelector(s);
const apiModal = $("#api-modal");
const app = $("#app");
const tabs = $("#main-tabs");
const cardGrid = $("#card-grid");
const browseView = $("#browse-view");
const detailView = $("#detail-view");
const detailBody = $("#detail-body");
const searchInput = $("#search-input");
const searchBtn = $("#search-btn");

// === Init ===
async function init() {
  await loadProviders();
  renderProviderGrid();
  if (currentProvider) selectProvider(currentProvider);
  if (currentProvider && apiKeys[currentProvider]) {
    showApp();
  } else {
    apiModal.classList.remove("hidden");
  }
  renderCards();
  bindEvents();
}

async function loadProviders() {
  try { providers = await (await fetch("/api/providers")).json(); } catch { providers = []; }
}

function renderProviderGrid() {
  $("#provider-grid").innerHTML = providers
    .map((p) => `<div class="provider-chip${p.id === currentProvider ? " active" : ""}" data-id="${p.id}">${p.name}</div>`)
    .join("");
}

function showApp() {
  apiModal.classList.add("hidden");
  app.classList.remove("hidden");
  const p = providers.find((x) => x.id === currentProvider);
  if (p) {
    $("#current-provider").textContent = p.name;
    $("#current-provider").classList.remove("hidden");
  }
}

// === Events ===
function bindEvents() {
  // Tabs
  tabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".tab");
    if (!tab) return;
    activeTab = tab.dataset.tab;
    tabs.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === activeTab));
    showBrowse();
    renderCards();
  });

  // Logo → home
  $("#logo-btn").onclick = () => { showBrowse(); renderCards(); };

  // Back button
  $("#back-btn").onclick = () => { showBrowse(); };

  // Search
  searchBtn.onclick = handleSearch;
  searchInput.addEventListener("keydown", (e) => { if (e.key === "Enter") handleSearch(); });

  // Card click
  cardGrid.addEventListener("click", (e) => {
    const card = e.target.closest(".card");
    if (card) showDetail(card.dataset.type, card.dataset.id);
  });

  // Provider grid
  $("#provider-grid").addEventListener("click", (e) => {
    const chip = e.target.closest(".provider-chip");
    if (chip) selectProvider(chip.dataset.id);
  });

  // Model select
  $("#model-select").addEventListener("change", () => {
    const sel = $("#model-select");
    if (sel.value === "__custom__") {
      $("#model-custom").style.display = "block";
    } else {
      $("#model-custom").style.display = "none";
      customModels[currentProvider] = sel.value;
      localStorage.setItem("buddha-models", JSON.stringify(customModels));
    }
  });

  // API key input
  let modelTimer = null;
  $("#api-key-input").addEventListener("input", (e) => {
    if (currentProvider) {
      apiKeys[currentProvider] = e.target.value;
      localStorage.setItem("buddha-api-keys", JSON.stringify(apiKeys));
      clearTimeout(modelTimer);
      if (e.target.value.trim().length > 5) {
        modelTimer = setTimeout(() => loadModelsForProvider(currentProvider), 600);
      }
    }
  });

  // Endpoint input
  let epTimer = null;
  $("#api-endpoint-input").addEventListener("input", (e) => {
    if (currentProvider) {
      customEndpoints[currentProvider] = e.target.value;
      localStorage.setItem("buddha-endpoints", JSON.stringify(customEndpoints));
      clearTimeout(epTimer);
      if (e.target.value.trim().length > 10) {
        epTimer = setTimeout(() => loadModelsForProvider(currentProvider), 800);
      }
    }
  });

  // Save / skip
  $("#api-save").onclick = () => {
    const key = $("#api-key-input").value.trim();
    if (!key || !currentProvider) return;
    apiKeys[currentProvider] = key;
    localStorage.setItem("buddha-api-keys", JSON.stringify(apiKeys));
    localStorage.setItem("buddha-provider", currentProvider);
    if (currentProvider === "custom") {
      customEndpoints[currentProvider] = $("#api-endpoint-input").value.trim();
      localStorage.setItem("buddha-endpoints", JSON.stringify(customEndpoints));
    }
    const m = $("#model-select").value === "__custom__" ? $("#model-custom").value.trim() : $("#model-select").value;
    if (m) { customModels[currentProvider] = m; localStorage.setItem("buddha-models", JSON.stringify(customModels)); }
    showApp();
  };
  $("#api-skip").onclick = () => showApp();
  $("#settings-btn").onclick = () => {
    apiModal.classList.remove("hidden");
    if (currentProvider) selectProvider(currentProvider);
  };
}

// === Provider ===
async function selectProvider(id) {
  currentProvider = id;
  const p = providers.find((x) => x.id === id);
  if (!p) return;
  $("#provider-grid").querySelectorAll(".provider-chip").forEach((el) => el.classList.toggle("active", el.dataset.id === id));
  $("#endpoint-row").style.display = p.needEndpoint ? "block" : "none";
  $("#api-key-input").value = apiKeys[id] || "";
  $("#api-endpoint-input").value = customEndpoints[id] || "";
  await loadModelsForProvider(id);
}

async function loadModelsForProvider(id) {
  const p = providers.find((x) => x.id === id);
  if (!p) return;
  const sel = $("#model-select");
  sel.innerHTML = '<option value="">加载中...</option>';
  sel.disabled = true;
  $("#model-custom").style.display = "none";

  if (p.hasBuiltinModels) { populateModels(p.builtinModels, id); return; }
  const key = apiKeys[id] || "";
  const ep = id === "custom" ? customEndpoints[id] : "";
  if (!key || (id === "custom" && !ep)) { populateModels(p.builtinModels || [], id); return; }
  try {
    const body = { provider: id, apiKey: key };
    if (ep) body.apiEndpoint = ep;
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    populateModels(data.models?.length ? data.models : p.builtinModels || [], id);
  } catch { populateModels(p.builtinModels || [], id); }
}

function populateModels(models, pid) {
  const sel = $("#model-select");
  sel.innerHTML = "";
  sel.disabled = false;
  models.forEach((m) => { const o = document.createElement("option"); o.value = m; o.textContent = m; sel.appendChild(o); });
  const co = document.createElement("option"); co.value = "__custom__"; co.textContent = "自定义模型..."; sel.appendChild(co);
  const saved = customModels[pid];
  if (saved && models.includes(saved)) { sel.value = saved; $("#model-custom").style.display = "none"; }
  else if (saved) { sel.value = "__custom__"; $("#model-custom").value = saved; $("#model-custom").style.display = "block"; }
  else { const p = providers.find((x) => x.id === pid); sel.value = p?.defaultModel || models[0] || ""; }
}

// === Browse / Detail ===
function showBrowse() {
  browseView.classList.remove("hidden");
  detailView.classList.add("hidden");
  currentDetail = null;
}

function showDetail(type, id) {
  const item = allData[type]?.find((x) => x.id === id);
  if (!item) return;
  currentDetail = { type, item };

  browseView.classList.add("hidden");
  detailView.classList.remove("hidden");

  if (type === "concepts") renderConceptDetail(item);
  else if (type === "scriptures") renderScriptureDetail(item);
  else if (type === "figures") renderFigureDetail(item);
}

// === Render cards ===
function renderCards(filter) {
  let items = [];
  if (activeTab === "concepts") items = concepts.map((c) => ({ ...c, _type: "concepts" }));
  else if (activeTab === "scriptures") items = scriptures.map((s) => ({ ...s, _type: "scriptures" }));
  else if (activeTab === "figures") items = figures.map((f) => ({ ...f, _type: "figures" }));

  if (filter) {
    const q = filter.toLowerCase();
    items = items.filter((x) =>
      (x.name && x.name.includes(q)) ||
      (x.summary && x.summary.includes(q)) ||
      (x.pinyin && x.pinyin.toLowerCase().includes(q)) ||
      (x.tradition && x.tradition.includes(q)) ||
      (x.title && x.title.includes(q)) ||
      (x.era && x.era.includes(q)) ||
      (x.fullName && x.fullName.includes(q)) ||
      (x.category && x.category.includes(q))
    );
  }

  cardGrid.innerHTML = items.map((item) => `
    <div class="card" data-type="${item._type}" data-id="${item.id}">
      <div class="card-top">
        <span class="card-icon">${item.icon || "📖"}</span>
        <span class="card-title">${item.name}</span>
        ${item.pinyin ? `<span class="card-meta">${item.pinyin}</span>` : ""}
      </div>
      <div class="card-summary">${item.summary || ""}</div>
      ${item.category ? `<span class="card-tag">${item.category}</span>` : ""}
      ${item.tradition ? `<span class="card-tag">${item.tradition}</span>` : ""}
      ${item.era ? `<span class="card-tag">${item.era}</span>` : ""}
    </div>
  `).join("");
}

// === Render detail: concept ===
function renderConceptDetail(c) {
  let html = `
    <h2 class="detail-title">${c.name}</h2>
    ${c.pinyin ? `<div class="detail-subtitle">${c.pinyin}</div>` : ""}
    <span class="detail-tag">${c.category || ""}</span>
    <div class="detail-summary">${c.summary || ""}</div>
  `;
  // SVG diagram for supported concepts
  const diagram = getDiagram(c.id);
  if (diagram) html += `<div class="diagram-container">${diagram}<div class="diagram-caption">${c.name}图解</div></div>`;
  // Seed explanation
  if (c.seed) html += `<div class="explanation-text">${c.seed}</div>`;
  // AI generate button
  html += `<div style="margin-top:28px"><button class="btn-primary" id="gen-btn">AI 换个比喻解释</button>
    <div id="gen-loading" class="loading hidden"><div class="dots"><span></span><span></span><span></span></div><span>生成中...</span></div>
    <div id="gen-text" class="explanation-text" style="margin-top:16px"></div></div>`;
  detailBody.innerHTML = html;
  // Bind generate
  const genBtn = $("#gen-btn");
  if (genBtn) genBtn.onclick = () => generateConceptExplanation(c);
}

// === Render detail: scripture ===
function renderScriptureDetail(s) {
  let html = `
    <h2 class="detail-title">${s.name}</h2>
    <div class="detail-subtitle">${s.fullName}</div>
    <span class="detail-tag">${s.tradition || ""}</span>
    <div class="detail-summary">${s.summary || ""}</div>
  `;
  if (s.coreParagraphs) {
    s.coreParagraphs.forEach((p, i) => {
      html += `
        <div class="scripture-section">
          <h3>第${i + 1}段</h3>
          <div class="original-text">${p.original}</div>
          <div class="explanation-text">${p.explanation}</div>
        </div>
      `;
    });
  }
  detailBody.innerHTML = html;
}

// === Render detail: figure ===
function renderFigureDetail(f) {
  let html = `
    <h2 class="detail-title">${f.name}</h2>
    <div class="detail-subtitle">${f.title || ""}</div>
    <div class="figure-meta">
      ${f.era ? `<span>${f.era}</span>` : ""}
      ${f.tradition ? `<span>${f.tradition}</span>` : ""}
    </div>
    <div class="detail-summary">${f.summary || ""}</div>
    <div class="figure-story">${f.story || ""}</div>
  `;
  detailBody.innerHTML = html;
}

// === Search (across all tabs) ===
function handleSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  browseView.classList.remove("hidden");
  detailView.classList.remove("hidden");
  detailView.classList.add("hidden");

  // Search across all three data types
  const ql = q.toLowerCase();
  const match = (x) =>
    (x.name && x.name.includes(ql)) ||
    (x.summary && x.summary.includes(ql)) ||
    (x.pinyin && x.pinyin.toLowerCase().includes(ql)) ||
    (x.tradition && x.tradition.includes(ql)) ||
    (x.title && x.title.includes(ql)) ||
    (x.era && x.era.includes(ql)) ||
    (x.fullName && x.fullName.includes(ql)) ||
    (x.category && x.category.includes(ql));

  const foundConcepts = concepts.filter(match).map((c) => ({ ...c, _type: "concepts" }));
  const foundScriptures = scriptures.filter(match).map((s) => ({ ...s, _type: "scriptures" }));
  const foundFigures = figures.filter(match).map((f) => ({ ...f, _type: "figures" }));

  const all = [...foundConcepts, ...foundScriptures, ...foundFigures];

  if (all.length === 1) {
    // Single result: go directly to detail
    showDetail(all[0]._type, all[0].id);
  } else {
    // Multiple results: show as mixed cards
    cardGrid.innerHTML = all.map((item) => `
      <div class="card" data-type="${item._type}" data-id="${item.id}">
        <div class="card-top">
          <span class="card-icon">${item.icon || "📖"}</span>
          <span class="card-title">${item.name}</span>
          ${item.pinyin ? `<span class="card-meta">${item.pinyin}</span>` : ""}
        </div>
        <div class="card-summary">${item.summary || ""}</div>
        ${item.category ? `<span class="card-tag">${item.category}</span>` : ""}
        ${item.tradition ? `<span class="card-tag">${item.tradition}</span>` : ""}
        ${item.era ? `<span class="card-tag">${item.era}</span>` : ""}
        <span class="card-tag">${item._type === "concepts" ? "概念" : item._type === "scriptures" ? "经典" : "人物"}</span>
      </div>
    `).join("");
  }
}

// === AI Generate ===
let generating = false;
async function generateConceptExplanation(c) {
  if (generating) return;
  if (!currentProvider || !apiKeys[currentProvider]) {
    alert("请先在设置中配置 AI 供应商和 API Key");
    return;
  }
  generating = true;
  const loading = $("#gen-loading");
  const text = $("#gen-text");
  const btn = $("#gen-btn");
  loading.classList.remove("hidden");
  text.textContent = "";
  btn.disabled = true;

  const model = customModels[currentProvider] || providers.find((x) => x.id === currentProvider)?.defaultModel || "";
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: currentProvider,
        apiKey: apiKeys[currentProvider],
        apiEndpoint: customEndpoints[currentProvider] || "",
        model,
        concept: { name: c.name, summary: c.summary },
        existingConcepts: concepts.slice(0, 5),
      }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.error || "请求失败"); }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", full = "";
    loading.classList.add("hidden");
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const d = line.slice(6).trim();
        if (d === "[DONE]") continue;
        try {
          const parsed = JSON.parse(d);
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.text) { full += parsed.text; text.textContent = full; }
        } catch (e) {
          if (e.message && !e.message.includes("JSON")) throw e;
        }
      }
    }
    if (!full) throw new Error("未收到响应内容");
  } catch (err) {
    text.innerHTML = `<span style="color:#c44">生成失败：${err.message}</span>`;
    loading.classList.add("hidden");
  }
  generating = false;
  btn.disabled = false;
}

// === SVG Diagrams ===
function getDiagram(id) {
  const diagrams = {
    sishengdi: `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg">
      <defs><marker id="ah" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6Z" fill="#c4956a"/></marker></defs>
      <rect x="20" y="20" width="160" height="60" rx="10" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
      <text x="100" y="48" text-anchor="middle" font-family="'Noto Serif SC'" font-size="14" fill="#2c2418">苦</text>
      <text x="100" y="66" text-anchor="middle" font-size="10" fill="#8a7e6e">生命本质是苦</text>
      <rect x="220" y="20" width="160" height="60" rx="10" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
      <text x="300" y="48" text-anchor="middle" font-family="'Noto Serif SC'" font-size="14" fill="#2c2418">集</text>
      <text x="300" y="66" text-anchor="middle" font-size="10" fill="#8a7e6e">苦因是贪嗔痴</text>
      <rect x="220" y="200" width="160" height="60" rx="10" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
      <text x="300" y="228" text-anchor="middle" font-family="'Noto Serif SC'" font-size="14" fill="#2c2418">灭</text>
      <text x="300" y="246" text-anchor="middle" font-size="10" fill="#8a7e6e">苦可以终结</text>
      <rect x="20" y="200" width="160" height="60" rx="10" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
      <text x="100" y="228" text-anchor="middle" font-family="'Noto Serif SC'" font-size="14" fill="#2c2418">道</text>
      <text x="100" y="246" text-anchor="middle" font-size="10" fill="#8a7e6e">八正道是方法</text>
      <line x1="180" y1="50" x2="220" y2="50" stroke="#c4956a" stroke-width="1.5" marker-end="url(#ah)"/>
      <line x1="300" y1="80" x2="300" y2="200" stroke="#c4956a" stroke-width="1.5" marker-end="url(#ah)"/>
      <line x1="220" y1="230" x2="180" y2="230" stroke="#c4956a" stroke-width="1.5" marker-end="url(#ah)"/>
      <line x1="100" y1="200" x2="100" y2="80" stroke="#c4956a" stroke-width="1.5" marker-end="url(#ah)"/>
    </svg>`,

    yinianyuan: `<svg viewBox="0 0 500 200" xmlns="http://www.w3.org/2000/svg">
      <defs><marker id="ah2" markerWidth="6" markerHeight="5" refX="6" refY="2.5" orient="auto"><path d="M0,0 L6,2.5 L0,5Z" fill="#c4956a"/></marker></defs>
      ${["无明","行","识","名色","六入","触","受","爱","取","有","生","老死"].map((t,i)=>{
        const x=20+i*40; return `<rect x="${x}" y="60" width="36" height="36" rx="6" fill="#f5ede4" stroke="#c4956a" stroke-width="1"/>
        <text x="${x+18}" y="82" text-anchor="middle" font-size="9" fill="#2c2418" font-family="'Noto Serif SC'">${t}</text>
        ${i<11?`<line x1="${x+36}" y1="78" x2="${x+40}" y2="78" stroke="#c4956a" stroke-width="1" marker-end="url(#ah2)"/>`:``}`;
      }).join("")}
      <path d="M20,96 Q20,140 250,140 Q480,140 480,96" fill="none" stroke="#c4956a" stroke-width="1" stroke-dasharray="4" marker-end="url(#ah2)"/>
      <text x="250" y="160" text-anchor="middle" font-size="10" fill="#8a7e6e">循环往复，直到抽掉其中一张牌</text>
    </svg>`,

    wuyun: `<svg viewBox="0 0 300 280" xmlns="http://www.w3.org/2000/svg">
      ${["色","受","想","行","识"].map((t,i)=>{
        const y=20+i*50; const w=260-i*30; const x=(300-w)/2;
        return `<rect x="${x}" y="${y}" width="${w}" height="40" rx="8" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
        <text x="150" y="${y+25}" text-anchor="middle" font-family="'Noto Serif SC'" font-size="13" fill="#2c2418">${t}</text>`;
      }).join("")}
      <text x="150" y="275" text-anchor="middle" font-size="10" fill="#8a7e6e">五层零件，没有一个叫"我"</text>
    </svg>`,

    liugen: `<svg viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg">
      ${["眼","耳","鼻","舌","身","意"].map((t,i)=>{
        const angle=(i*60-90)*Math.PI/180;
        const cx=180+90*Math.cos(angle), cy=130+90*Math.sin(angle);
        return `<circle cx="${cx}" cy="${cy}" r="28" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
        <text x="${cx}" y="${cy+5}" text-anchor="middle" font-family="'Noto Serif SC'" font-size="13" fill="#2c2418">${t}</text>
        <line x1="180" y1="130" x2="${cx}" y2="${cy}" stroke="#c4956a" stroke-width="1" stroke-dasharray="3"/>`;
      }).join("")}
      <circle cx="180" cy="130" r="30" fill="#c4956a" opacity="0.15" stroke="#c4956a" stroke-width="1.5"/>
      <text x="180" y="135" text-anchor="middle" font-family="'Noto Serif SC'" font-size="12" fill="#2c2418">心</text>
    </svg>`,
  };
  return diagrams[id] || null;
}

// === Boot ===
init();
