# 一花一世界

佛学入门知识库与生活化比喻解释工具。项目使用 Express 提供静态页面与 AI 代理接口，前端使用原生 HTML/CSS/JavaScript，无构建步骤。

## 功能

- 总览、概念、经典、人物四种浏览入口
- 全库搜索与分类筛选
- 概念详情页内置生活化解释与部分图解
- 经典详情页展示核心段落与解释
- 人物详情页展示故事、贡献与相关索引
- 支持多家 AI 供应商生成新的概念比喻解释

当前知识库规模：

- 74 个佛学概念
- 24 部经典与论典
- 30 位人物、佛与菩萨

## 启动

```bash
npm install
npm start
```

默认地址：

```text
http://127.0.0.1:3721
```

可用环境变量：

```bash
HOST=127.0.0.1 PORT=3721 AI_TIMEOUT_MS=120000 npm start
```

默认只监听 `127.0.0.1`，避免把本地 API 代理暴露到局域网。

## 验证

```bash
npm run check
```

检查内容包括：

- 服务端、前端和数据文件的 JS 语法
- 数据 ID 是否重复
- 必填字段是否缺失
- `related` 引用是否指向存在的条目

## AI 供应商

设置弹窗中可选择 Anthropic、OpenAI、DeepSeek、Moonshot、智谱、通义千问、SiliconFlow、OpenRouter 或自定义 OpenAI 兼容接口。

注意：

- API Key 存在浏览器 `localStorage`，适合本机使用，不建议直接部署成公网服务。
- 自定义接口只允许 `https`，除非地址是 `localhost`、`127.0.0.1` 或 `::1`。
- 服务端会给上游 AI 请求设置超时，默认 120 秒。

## 目录

```text
server.js                 Express 服务与 AI 代理
public/index.html         页面结构
public/style.css          界面样式
public/app.js             前端状态、搜索、渲染与 AI 流式响应
public/data/concepts.js   概念知识库
public/data/scriptures.js 经典与论典知识库
public/data/figures.js    人物与菩萨知识库
scripts/check-data.js     数据一致性检查
```
