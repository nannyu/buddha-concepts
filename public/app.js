import concepts from "./data/concepts.js";
import scriptures from "./data/scriptures.js";
import figures from "./data/figures.js";

const STORAGE = {
  provider: "buddha-provider",
  apiKeys: "buddha-api-keys",
  endpoints: "buddha-endpoints",
  models: "buddha-models",
};

const typeMeta = {
  all: { label: "总览" },
  concepts: { label: "概念" },
  scriptures: { label: "经典" },
  figures: { label: "人物" },
};

let providers = [];
let currentProvider = localStorage.getItem(STORAGE.provider) || "";
let apiKeys = readStoredObject(STORAGE.apiKeys);
let customEndpoints = readStoredObject(STORAGE.endpoints);
let customModels = readStoredObject(STORAGE.models);
let activeTab = "all";
let activeCategory = "all";
let activeQuery = "";
let currentDetail = null;
let generating = false;

const allData = { concepts, scriptures, figures };

const $ = (selector) => document.querySelector(selector);
const apiModal = $("#api-modal");
const app = $("#app");
const tabs = $("#main-tabs");
const cardGrid = $("#card-grid");
const browseView = $("#browse-view");
const detailView = $("#detail-view");
const detailBody = $("#detail-body");
const searchInput = $("#search-input");
const searchBtn = $("#search-btn");
const categoryFilters = $("#category-filters");
const knowledgeStats = $("#knowledge-stats");

init();

async function init() {
  await loadProviders();
  renderProviderGrid();
  bindEvents();

  if (currentProvider) {
    await selectProvider(currentProvider);
  }

  if (currentProvider && apiKeys[currentProvider]) {
    showApp();
  } else {
    apiModal.classList.remove("hidden");
  }

  renderKnowledgeChrome();
  renderCards();
}

function readStoredObject(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    localStorage.removeItem(key);
    return {};
  }
}

function storeObject(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalize(value) {
  return String(value ?? "").toLowerCase().trim();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

async function loadProviders() {
  try {
    const response = await fetch("/api/providers");
    const data = await response.json();
    providers = Array.isArray(data) ? data : [];
  } catch {
    providers = [];
  }
}

function renderProviderGrid() {
  $("#provider-grid").innerHTML = providers.map((provider) => `
    <div class="provider-chip${provider.id === currentProvider ? " active" : ""}" data-id="${escapeHtml(provider.id)}">
      ${escapeHtml(provider.name)}
    </div>
  `).join("");
}

function showApp() {
  apiModal.classList.add("hidden");
  app.classList.remove("hidden");
  const provider = providers.find((item) => item.id === currentProvider);
  $("#current-provider").textContent = provider ? provider.name : "离线浏览";
  $("#current-provider").classList.remove("hidden");
}

function bindEvents() {
  tabs.addEventListener("click", (event) => {
    const tab = event.target.closest(".tab");
    if (!tab) return;
    activeTab = tab.dataset.tab;
    activeCategory = "all";
    setActiveTab();
    showBrowse();
    renderKnowledgeChrome();
    renderCards();
  });

  $("#logo-btn").onclick = () => {
    activeTab = "all";
    activeCategory = "all";
    activeQuery = "";
    searchInput.value = "";
    setActiveTab();
    showBrowse();
    renderKnowledgeChrome();
    renderCards();
  };

  $("#back-btn").onclick = showBrowse;

  searchBtn.onclick = handleSearch;
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") handleSearch();
  });
  searchInput.addEventListener("input", () => {
    if (!searchInput.value.trim() && activeQuery) {
      activeQuery = "";
      renderCards();
    }
  });

  categoryFilters.addEventListener("click", (event) => {
    const chip = event.target.closest(".filter-chip");
    if (!chip) return;
    activeCategory = chip.dataset.category;
    showBrowse();
    renderKnowledgeChrome();
    renderCards();
  });

  cardGrid.addEventListener("click", (event) => {
    const card = event.target.closest(".card");
    if (card) showDetail(card.dataset.type, card.dataset.id);
  });

  $("#provider-grid").addEventListener("click", (event) => {
    const chip = event.target.closest(".provider-chip");
    if (chip) selectProvider(chip.dataset.id);
  });

  $("#model-select").addEventListener("change", () => {
    const select = $("#model-select");
    if (select.value === "__custom__") {
      $("#model-custom").style.display = "block";
      return;
    }

    $("#model-custom").style.display = "none";
    customModels[currentProvider] = select.value;
    storeObject(STORAGE.models, customModels);
  });

  let modelTimer = null;
  $("#api-key-input").addEventListener("input", (event) => {
    if (!currentProvider) return;
    apiKeys[currentProvider] = event.target.value;
    storeObject(STORAGE.apiKeys, apiKeys);
    clearTimeout(modelTimer);
    if (event.target.value.trim().length > 5) {
      modelTimer = setTimeout(() => loadModelsForProvider(currentProvider), 600);
    }
  });

  let endpointTimer = null;
  $("#api-endpoint-input").addEventListener("input", (event) => {
    if (!currentProvider) return;
    customEndpoints[currentProvider] = event.target.value;
    storeObject(STORAGE.endpoints, customEndpoints);
    clearTimeout(endpointTimer);
    if (event.target.value.trim().length > 10) {
      endpointTimer = setTimeout(() => loadModelsForProvider(currentProvider), 800);
    }
  });

  $("#api-save").onclick = saveApiSettings;
  $("#api-skip").onclick = showApp;
  $("#settings-btn").onclick = () => {
    apiModal.classList.remove("hidden");
    if (currentProvider) selectProvider(currentProvider);
  };
}

function setActiveTab() {
  tabs.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === activeTab);
  });
}

function handleSearch() {
  activeQuery = searchInput.value.trim();
  activeCategory = "all";
  if (activeQuery) {
    activeTab = "all";
    setActiveTab();
  }
  showBrowse();
  renderKnowledgeChrome();
  renderCards();
}

function saveApiSettings() {
  const key = $("#api-key-input").value.trim();
  if (!key || !currentProvider) {
    alert("请选择供应商并填写 API Key");
    return;
  }

  if (currentProvider === "custom" && !$("#api-endpoint-input").value.trim()) {
    alert("自定义供应商需要填写 API 地址");
    return;
  }

  apiKeys[currentProvider] = key;
  localStorage.setItem(STORAGE.provider, currentProvider);
  storeObject(STORAGE.apiKeys, apiKeys);

  if (currentProvider === "custom") {
    customEndpoints[currentProvider] = $("#api-endpoint-input").value.trim();
    storeObject(STORAGE.endpoints, customEndpoints);
  }

  const selected = $("#model-select").value === "__custom__"
    ? $("#model-custom").value.trim()
    : $("#model-select").value;
  if (selected) {
    customModels[currentProvider] = selected;
    storeObject(STORAGE.models, customModels);
  }

  showApp();
}

async function selectProvider(id) {
  currentProvider = id;
  const provider = providers.find((item) => item.id === id);
  if (!provider) return;

  $("#provider-grid").querySelectorAll(".provider-chip").forEach((element) => {
    element.classList.toggle("active", element.dataset.id === id);
  });
  $("#endpoint-row").style.display = provider.needEndpoint ? "block" : "none";
  $("#api-key-input").value = apiKeys[id] || "";
  $("#api-endpoint-input").value = customEndpoints[id] || "";
  await loadModelsForProvider(id);
}

async function loadModelsForProvider(id) {
  const provider = providers.find((item) => item.id === id);
  if (!provider) return;

  const select = $("#model-select");
  select.innerHTML = '<option value="">加载中...</option>';
  select.disabled = true;
  $("#model-custom").style.display = "none";

  if (provider.hasBuiltinModels) {
    populateModels(provider.builtinModels || [], id);
    return;
  }

  const key = apiKeys[id] || "";
  const endpoint = id === "custom" ? customEndpoints[id] : "";
  if (!key || (id === "custom" && !endpoint)) {
    populateModels(provider.builtinModels || [], id);
    return;
  }

  try {
    const body = { provider: id, apiKey: key };
    if (endpoint) body.apiEndpoint = endpoint;
    const response = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    populateModels(data.models?.length ? data.models : provider.builtinModels || [], id);
  } catch {
    populateModels(provider.builtinModels || [], id);
  }
}

function populateModels(models, providerId) {
  const select = $("#model-select");
  select.innerHTML = "";
  select.disabled = false;

  models.forEach((model) => {
    const option = document.createElement("option");
    option.value = model;
    option.textContent = model;
    select.appendChild(option);
  });

  const customOption = document.createElement("option");
  customOption.value = "__custom__";
  customOption.textContent = "自定义模型...";
  select.appendChild(customOption);

  const saved = customModels[providerId];
  if (saved && models.includes(saved)) {
    select.value = saved;
    $("#model-custom").style.display = "none";
  } else if (saved) {
    select.value = "__custom__";
    $("#model-custom").value = saved;
    $("#model-custom").style.display = "block";
  } else {
    const provider = providers.find((item) => item.id === providerId);
    select.value = provider?.defaultModel || models[0] || "__custom__";
  }
}

function showBrowse() {
  browseView.classList.remove("hidden");
  detailView.classList.add("hidden");
  currentDetail = null;
}

function showDetail(type, id) {
  const item = allData[type]?.find((entry) => entry.id === id);
  if (!item) return;
  currentDetail = { type, item };
  browseView.classList.add("hidden");
  detailView.classList.remove("hidden");

  if (type === "concepts") renderConceptDetail(item);
  if (type === "scriptures") renderScriptureDetail(item);
  if (type === "figures") renderFigureDetail(item);
}

function getTypedItems(tab = activeTab) {
  if (tab === "all") {
    return [
      ...concepts.map((item) => ({ ...item, _type: "concepts" })),
      ...scriptures.map((item) => ({ ...item, _type: "scriptures" })),
      ...figures.map((item) => ({ ...item, _type: "figures" })),
    ];
  }

  return (allData[tab] || []).map((item) => ({ ...item, _type: tab }));
}

function getItemCategory(item) {
  return item.category || item.tradition || item.title || "";
}

function searchableText(item) {
  const paragraphText = Array.isArray(item.coreParagraphs)
    ? item.coreParagraphs.map((paragraph) => `${paragraph.original || ""} ${paragraph.explanation || ""}`).join(" ")
    : "";
  return [
    item.name,
    item.fullName,
    item.pinyin,
    item.summary,
    item.category,
    item.tradition,
    item.title,
    item.era,
    item.seed,
    item.story,
    paragraphText,
    ...(item.tags || []),
    ...(item.keywords || []),
    ...(item.related || []),
    ...(item.contributions || []),
  ].join(" ");
}

function filterItems() {
  const query = normalize(activeQuery);
  return getTypedItems().filter((item) => {
    const categoryMatch = activeCategory === "all"
      || getItemCategory(item) === activeCategory
      || (item.tags || []).includes(activeCategory);
    const queryMatch = !query || normalize(searchableText(item)).includes(query);
    return categoryMatch && queryMatch;
  });
}

function renderKnowledgeChrome() {
  const label = typeMeta[activeTab]?.label || "总览";
  knowledgeStats.innerHTML = `
    <span>${concepts.length} 个概念</span>
    <span>${scriptures.length} 部经典与论典</span>
    <span>${figures.length} 位人物与菩萨</span>
    <strong>当前：${escapeHtml(label)}</strong>
  `;

  const categories = unique(getTypedItems().map(getItemCategory));
  categoryFilters.innerHTML = [
    renderFilterChip("all", "全部"),
    ...categories.map((category) => renderFilterChip(category, category)),
  ].join("");
}

function renderFilterChip(value, label) {
  return `
    <button class="filter-chip${activeCategory === value ? " active" : ""}" data-category="${escapeHtml(value)}">
      ${escapeHtml(label)}
    </button>
  `;
}

function renderCards() {
  const items = filterItems();
  if (!items.length) {
    cardGrid.innerHTML = `
      <div class="empty-state">
        <h3>没有找到匹配内容</h3>
        <p>换一个关键词，或回到总览继续浏览。</p>
      </div>
    `;
    return;
  }

  cardGrid.innerHTML = items.map(renderCard).join("");
}

function renderCard(item) {
  const tags = unique([
    typeMeta[item._type]?.label,
    getItemCategory(item),
    item.tradition,
    item.era,
    ...(item.tags || []).slice(0, 2),
  ]);

  return `
    <div class="card" data-type="${escapeHtml(item._type)}" data-id="${escapeHtml(item.id)}">
      <div class="card-top">
        <span class="card-icon">${escapeHtml(item.icon || "书")}</span>
        <span class="card-title">${escapeHtml(item.name)}</span>
        ${item.pinyin ? `<span class="card-meta">${escapeHtml(item.pinyin)}</span>` : ""}
      </div>
      <div class="card-summary">${escapeHtml(item.summary || "")}</div>
      <div class="card-tags">${tags.map((tag) => `<span class="card-tag">${escapeHtml(tag)}</span>`).join("")}</div>
    </div>
  `;
}

function renderDetailHeader(item, type) {
  const subtitle = item.fullName || item.pinyin || item.title || "";
  const tags = unique([
    typeMeta[type]?.label,
    getItemCategory(item),
    item.tradition,
    item.era,
    item.type,
    ...(item.tags || []),
  ]);

  return `
    <h2 class="detail-title">${escapeHtml(item.name)}</h2>
    ${subtitle ? `<div class="detail-subtitle">${escapeHtml(subtitle)}</div>` : ""}
    <div class="detail-tags">${tags.map((tag) => `<span class="detail-tag">${escapeHtml(tag)}</span>`).join("")}</div>
    <div class="detail-summary">${escapeHtml(item.summary || "")}</div>
  `;
}

function renderKeywords(item) {
  const values = unique([...(item.keywords || []), ...(item.related || [])].map(resolveConceptName));
  if (!values.length) return "";
  return `
    <div class="knowledge-section compact">
      <h3>相关索引</h3>
      <div class="inline-pills">${values.map((value) => `<span>${escapeHtml(value)}</span>`).join("")}</div>
    </div>
  `;
}

function resolveConceptName(idOrName) {
  return getTypedItems("all").find((item) => item.id === idOrName)?.name || idOrName;
}

function renderConceptDetail(concept) {
  let html = renderDetailHeader(concept, "concepts");
  const diagram = getDiagram(concept.id);
  if (diagram) {
    html += `<div class="diagram-container">${diagram}<div class="diagram-caption">${escapeHtml(concept.name)}图解</div></div>`;
  }
  if (concept.seed) {
    html += `
      <div class="knowledge-section">
        <h3>生活化解释</h3>
        <div class="explanation-text">${escapeHtml(concept.seed)}</div>
      </div>
    `;
  }
  html += renderKeywords(concept);
  html += `
    <div class="ai-panel">
      <button class="btn-primary" id="gen-btn">AI 换个比喻解释</button>
      <div id="gen-loading" class="loading hidden"><div class="dots"><span></span><span></span><span></span></div><span>生成中...</span></div>
      <div id="gen-text" class="explanation-text generated-text"></div>
    </div>
  `;
  detailBody.innerHTML = html;
  $("#gen-btn").onclick = () => generateConceptExplanation(concept);
}

function renderScriptureDetail(scripture) {
  let html = renderDetailHeader(scripture, "scriptures");
  if (scripture.coreParagraphs?.length) {
    html += scripture.coreParagraphs.map((paragraph, index) => `
      <div class="scripture-section">
        <h3>核心段落 ${index + 1}</h3>
        <div class="original-text">${escapeHtml(paragraph.original)}</div>
        <div class="explanation-text">${escapeHtml(paragraph.explanation)}</div>
      </div>
    `).join("");
  }
  html += renderKeywords(scripture);
  detailBody.innerHTML = html;
}

function renderFigureDetail(figure) {
  let html = renderDetailHeader(figure, "figures");
  if (figure.story) {
    html += `
      <div class="knowledge-section">
        <h3>人物故事</h3>
        <div class="figure-story">${escapeHtml(figure.story)}</div>
      </div>
    `;
  }
  if (figure.contributions?.length) {
    html += `
      <div class="knowledge-section compact">
        <h3>知识索引</h3>
        <div class="inline-pills">${figure.contributions.map((value) => `<span>${escapeHtml(value)}</span>`).join("")}</div>
      </div>
    `;
  }
  html += renderKeywords(figure);
  detailBody.innerHTML = html;
}

async function generateConceptExplanation(concept) {
  if (generating) return;
  if (!currentProvider || !apiKeys[currentProvider]) {
    alert("请先在设置中配置 AI 供应商和 API Key");
    return;
  }

  generating = true;
  const loading = $("#gen-loading");
  const text = $("#gen-text");
  const button = $("#gen-btn");
  loading.classList.remove("hidden");
  text.classList.remove("error-text");
  text.textContent = "";
  button.disabled = true;

  const model = customModels[currentProvider] || providers.find((item) => item.id === currentProvider)?.defaultModel || "";

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: currentProvider,
        apiKey: apiKeys[currentProvider],
        apiEndpoint: customEndpoints[currentProvider] || "",
        model,
        concept: { name: concept.name, summary: concept.summary },
        existingConcepts: concepts.filter((item) => item.id !== concept.id).slice(0, 8),
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "请求失败");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    loading.classList.add("hidden");

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const payload = line.slice(6).trim();
        if (payload === "[DONE]") continue;
        const parsed = JSON.parse(payload);
        if (parsed.error) throw new Error(parsed.error);
        if (parsed.text) {
          fullText += parsed.text;
          text.textContent = fullText;
        }
      }
    }

    if (!fullText) throw new Error("未收到响应内容");
  } catch (err) {
    text.classList.add("error-text");
    text.textContent = `生成失败：${err.message}`;
    loading.classList.add("hidden");
  } finally {
    generating = false;
    button.disabled = false;
  }
}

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
    shier_yinyuan: `<svg viewBox="0 0 500 200" xmlns="http://www.w3.org/2000/svg">
      <defs><marker id="ah2" markerWidth="6" markerHeight="5" refX="6" refY="2.5" orient="auto"><path d="M0,0 L6,2.5 L0,5Z" fill="#c4956a"/></marker></defs>
      ${["无明","行","识","名色","六入","触","受","爱","取","有","生","老死"].map((text,index)=>{
        const x = 20 + index * 40;
        return `<rect x="${x}" y="60" width="36" height="36" rx="6" fill="#f5ede4" stroke="#c4956a" stroke-width="1"/>
        <text x="${x + 18}" y="82" text-anchor="middle" font-size="9" fill="#2c2418" font-family="'Noto Serif SC'">${text}</text>
        ${index < 11 ? `<line x1="${x + 36}" y1="78" x2="${x + 40}" y2="78" stroke="#c4956a" stroke-width="1" marker-end="url(#ah2)"/>` : ""}`;
      }).join("")}
      <path d="M20,96 Q20,140 250,140 Q480,140 480,96" fill="none" stroke="#c4956a" stroke-width="1" stroke-dasharray="4" marker-end="url(#ah2)"/>
      <text x="250" y="160" text-anchor="middle" font-size="10" fill="#8a7e6e">循环往复，直到抽掉其中一环</text>
    </svg>`,
    wuyun: `<svg viewBox="0 0 300 280" xmlns="http://www.w3.org/2000/svg">
      ${["色","受","想","行","识"].map((text,index)=>{
        const y = 20 + index * 50;
        const width = 260 - index * 30;
        const x = (300 - width) / 2;
        return `<rect x="${x}" y="${y}" width="${width}" height="40" rx="8" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
        <text x="150" y="${y + 25}" text-anchor="middle" font-family="'Noto Serif SC'" font-size="13" fill="#2c2418">${text}</text>`;
      }).join("")}
      <text x="150" y="275" text-anchor="middle" font-size="10" fill="#8a7e6e">五层零件，没有一个固定的我</text>
    </svg>`,
    liugen: `<svg viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg">
      ${["眼","耳","鼻","舌","身","意"].map((text,index)=>{
        const angle = (index * 60 - 90) * Math.PI / 180;
        const cx = 180 + 90 * Math.cos(angle);
        const cy = 130 + 90 * Math.sin(angle);
        return `<circle cx="${cx}" cy="${cy}" r="28" fill="#f5ede4" stroke="#c4956a" stroke-width="1.5"/>
        <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="'Noto Serif SC'" font-size="13" fill="#2c2418">${text}</text>
        <line x1="180" y1="130" x2="${cx}" y2="${cy}" stroke="#c4956a" stroke-width="1" stroke-dasharray="3"/>`;
      }).join("")}
      <circle cx="180" cy="130" r="30" fill="#c4956a" opacity="0.15" stroke="#c4956a" stroke-width="1.5"/>
      <text x="180" y="135" text-anchor="middle" font-family="'Noto Serif SC'" font-size="12" fill="#2c2418">心</text>
    </svg>`,
  };
  return diagrams[id] || null;
}
