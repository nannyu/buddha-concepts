import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3721);
const HOST = process.env.HOST || "127.0.0.1";
const REQUEST_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 120000);

app.use(express.json({ limit: "64kb" }));
app.use(express.static(join(__dirname, "public")));

// === AI 供应商配置 ===
const PROVIDERS = {
  anthropic: {
    name: "Anthropic",
    endpoint: "https://api.anthropic.com/v1/messages",
    format: "anthropic",
    defaultModel: "claude-sonnet-4-20250514",
    models: ["claude-sonnet-4-20250514", "claude-haiku-4-5-20251001", "claude-opus-4-20250514"],
  },
  openai: {
    name: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    format: "openai",
    defaultModel: "gpt-4o",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "o1-mini"],
  },
  deepseek: {
    name: "DeepSeek",
    endpoint: "https://api.deepseek.com/v1/chat/completions",
    format: "openai",
    defaultModel: "deepseek-chat",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  moonshot: {
    name: "Moonshot (Kimi)",
    endpoint: "https://api.moonshot.cn/v1/chat/completions",
    format: "openai",
    defaultModel: "moonshot-v1-8k",
    models: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
  },
  zhipu: {
    name: "智谱 AI (GLM)",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    format: "openai",
    defaultModel: "glm-4-flash",
    models: ["glm-4-flash", "glm-4", "glm-4-air", "glm-4-long"],
  },
  qwen: {
    name: "通义千问",
    endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    format: "openai",
    defaultModel: "qwen-plus",
    models: ["qwen-turbo", "qwen-plus", "qwen-max", "qwen-long"],
  },
  siliconflow: {
    name: "SiliconFlow",
    endpoint: "https://api.siliconflow.cn/v1/chat/completions",
    format: "openai",
    defaultModel: "Qwen/Qwen2.5-7B-Instruct",
    models: ["Qwen/Qwen2.5-7B-Instruct", "Qwen/Qwen2.5-14B-Instruct", "deepseek-ai/DeepSeek-V3", "Pro/Qwen/Qwen2.5-7B-Instruct"],
  },
  openrouter: {
    name: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    format: "openai",
    defaultModel: "anthropic/claude-sonnet-4-20250514",
    models: ["anthropic/claude-sonnet-4-20250514", "openai/gpt-4o", "google/gemini-2.0-flash-001", "deepseek/deepseek-chat"],
  },
  custom: {
    name: "自定义 (OpenAI 兼容)",
    endpoint: "",
    format: "openai",
    defaultModel: "",
    models: [],
  },
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function validateCustomEndpoint(endpoint) {
  const raw = String(endpoint || "").trim();
  if (!raw) {
    throw new Error("自定义供应商需要提供 API 地址");
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("API 地址格式不正确");
  }

  if (!["https:", "http:"].includes(url.protocol)) {
    throw new Error("API 地址只支持 http 或 https");
  }

  if (url.username || url.password) {
    throw new Error("API 地址不能包含用户名或密码");
  }

  if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("非本机自定义 API 地址必须使用 https");
  }

  return url.toString();
}

function getEndpoint(provider, providerConfig, apiEndpoint) {
  if (provider !== "custom") return providerConfig.endpoint;
  return validateCustomEndpoint(apiEndpoint);
}

function inferModelsUrl(endpoint) {
  const url = new URL(endpoint);
  const normalizedPath = url.pathname.replace(/\/+$/, "");
  if (/\/chat\/completions$/u.test(normalizedPath)) {
    url.pathname = normalizedPath.replace(/\/chat\/completions$/u, "/models");
  } else {
    url.pathname = `${normalizedPath}/models`;
  }
  url.search = "";
  url.hash = "";
  return url.toString();
}

function normalizeConcept(concept) {
  if (!concept || typeof concept !== "object") {
    throw new Error("概念参数格式不正确");
  }

  const name = String(concept.name || "").trim();
  const summary = String(concept.summary || "").trim();
  if (!name || name.length > 80) {
    throw new Error("概念名称为空或过长");
  }

  return {
    name,
    summary: summary.slice(0, 500),
  };
}

function normalizeExistingConcepts(existingConcepts) {
  if (!Array.isArray(existingConcepts)) return [];
  return existingConcepts.slice(0, 8).map((item) => ({
    name: String(item?.name || "").slice(0, 80),
    summary: String(item?.summary || "").slice(0, 240),
  })).filter((item) => item.name);
}

function sendStreamError(res, err) {
  const message = err?.name === "TimeoutError" || err?.name === "AbortError"
    ? "上游请求超时，请稍后重试"
    : err?.message || "服务器内部错误";

  if (res.headersSent) {
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    res.end();
    return;
  }

  res.status(500).json({ error: message });
}

// === 构建 prompt ===
function buildPrompt(concept, existingConcepts) {
  const conceptList = existingConcepts
    ? existingConcepts.map((c) => `「${c.name}」：${c.summary}`).join("\n")
    : "";

  const systemPrompt = `你是一位佛学启蒙老师，擅长用日常生活中最简单的比喻来解释佛学概念。

你的风格：
- 用一个生活场景或物件作为核心比喻，层层递进
- 语言口语化、有温度，像朋友在聊天
- 每个概念用 100-200 字讲清楚，不要学术腔
- 从具体场景出发，自然引出佛学概念
- 结尾可以点睛，但不要说教

已有的概念比喻风格参考：
${conceptList}

请为用户给出的佛学概念，用同样的风格写一段比喻解释。`;

  const userMessage = `请为「${concept.name}」这个佛学概念写一段比喻解释。概念的简要说明：${concept.summary || "用户自定义概念"}。请用生活化的比喻来讲清楚这个概念。`;

  return { systemPrompt, userMessage };
}

// === Anthropic 格式 ===
function buildAnthropicBody(systemPrompt, userMessage, model) {
  return {
    model,
    max_tokens: 1024,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
    stream: true,
  };
}

function parseAnthropicEvent(line) {
  if (!line.startsWith("data: ")) return null;
  const data = line.slice(6).trim();
  if (data === "[DONE]") return { done: true };
  try {
    const parsed = JSON.parse(data);
    if (parsed.type === "content_block_delta" && parsed.delta?.text) {
      return { text: parsed.delta.text };
    }
  } catch {}
  return null;
}

// === OpenAI 兼容格式 ===
function buildOpenAIBody(systemPrompt, userMessage, model) {
  return {
    model,
    max_tokens: 1024,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    stream: true,
  };
}

function parseOpenAIEvent(line) {
  if (!line.startsWith("data: ")) return null;
  const data = line.slice(6).trim();
  if (data === "[DONE]") return { done: true };
  try {
    const parsed = JSON.parse(data);
    const delta = parsed.choices?.[0]?.delta?.content;
    if (delta) return { text: delta };
  } catch {}
  return null;
}

// === 代理路由 ===
app.post("/api/generate", async (req, res) => {
  const { provider, apiKey, apiEndpoint, model, concept, existingConcepts } = req.body;

  if (!provider || !apiKey || !concept) {
    return res.status(400).json({ error: "缺少必要参数" });
  }

  const providerConfig = PROVIDERS[provider];
  if (!providerConfig) {
    return res.status(400).json({ error: `不支持的供应商: ${provider}` });
  }

  let endpoint;
  let normalizedConcept;
  let normalizedExamples;
  try {
    endpoint = getEndpoint(provider, providerConfig, apiEndpoint);
    normalizedConcept = normalizeConcept(concept);
    normalizedExamples = normalizeExistingConcepts(existingConcepts);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const selectedModel = model || providerConfig.defaultModel;

  if (!endpoint) {
    return res.status(400).json({ error: "自定义供应商需要提供 API 地址" });
  }

  const { systemPrompt, userMessage } = buildPrompt(normalizedConcept, normalizedExamples);

  // 构建请求体和 header
  let requestBody, headers;

  if (providerConfig.format === "anthropic") {
    requestBody = buildAnthropicBody(systemPrompt, userMessage, selectedModel);
    headers = {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    };
  } else {
    requestBody = buildOpenAIBody(systemPrompt, userMessage, selectedModel);
    headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: err });
    }

    // SSE 转发
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parseEvent = providerConfig.format === "anthropic" ? parseAnthropicEvent : parseOpenAIEvent;
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const result = parseEvent(line);
        if (!result) continue;
        if (result.done) {
          res.write("data: [DONE]\n\n");
        } else if (result.text) {
          res.write(`data: ${JSON.stringify({ text: result.text })}\n\n`);
        }
      }
    }

    res.end();
  } catch (err) {
    sendStreamError(res, err);
  }
});

// 获取供应商列表
app.get("/api/providers", (_req, res) => {
  const list = Object.entries(PROVIDERS).map(([id, p]) => ({
    id,
    name: p.name,
    defaultModel: p.defaultModel,
    needEndpoint: id === "custom",
    hasBuiltinModels: id === "anthropic",
    builtinModels: p.models,
  }));
  res.json(list);
});

// 自动获取模型列表
app.post("/api/models", async (req, res) => {
  const { provider, apiKey, apiEndpoint } = req.body;

  if (!provider || !apiKey) {
    return res.status(400).json({ error: "缺少 provider 或 apiKey" });
  }

  const providerConfig = PROVIDERS[provider];
  if (!providerConfig) {
    return res.status(400).json({ error: `不支持的供应商: ${provider}` });
  }

  // Anthropic 没有公开 /models 端点，返回内置列表
  if (provider === "anthropic") {
    return res.json({ models: providerConfig.models });
  }

  // 构建 models 端点 URL
  let modelsUrl;
  try {
    const endpoint = getEndpoint(provider, providerConfig, apiEndpoint);
    modelsUrl = inferModelsUrl(endpoint);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    const isAnthropic = providerConfig.format === "anthropic";
    const headers = isAnthropic
      ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
      : { Authorization: `Bearer ${apiKey}` };

    const response = await fetch(modelsUrl, { headers, signal: AbortSignal.timeout(10000) });

    if (!response.ok) {
      // 获取失败，返回内置列表
      return res.json({ models: providerConfig.models || [], fallback: true });
    }

    const data = await response.json();

    // OpenAI 格式: { data: [{ id: "gpt-4o", ... }] }
    if (data.data && Array.isArray(data.data)) {
      const models = data.data
        .map((m) => m.id)
        .filter((id) => typeof id === "string")
        .sort();
      return res.json({ models });
    }

    // 其他格式兜底
    return res.json({ models: providerConfig.models || [], fallback: true });
  } catch {
    // 超时或网络错误，返回内置列表
    return res.json({ models: providerConfig.models || [], fallback: true });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`佛学概念解释器已启动: http://${HOST}:${PORT}`);
});
