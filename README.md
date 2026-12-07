# 静答 / Quiet Answer

[中文](#中文) · [English](#english)

一个用于 DeepSeek Harness 的插件：让会话**只回答、不动手**。

## 中文

### 效果

- 输入框左下角（权限选择器旁）出现常驻的 **● 静答** 按钮。点一下开启（变蓝高亮），再点一下恢复。
- 也可用 `/quiet`、`/quiet on`、`/quiet off`；旧写法 `/answer` 仍然可用。
- 状态按会话保存，恢复会话和 fork 后依然有效。

### 设置

设置**不依赖 DSH 的设置页**：点输入框「仅回答」右侧的 **⚙** 打开独立设置面板。

面板由插件自己的 Host 路由 `/quiet-answer/config` 提供（只监听回环地址、仅接受同源请求），设置保存在 profile 目录下的 `quiet-answer.json`，保存后从下一次模型步骤起生效。

> 早期版本曾把配置注册为 Loader 行的 `Config`，但 DSH 的设置页没有为 bundle 贡献的行提供服务，卡片一直停在「读取中…」。现在改为插件自管设置，彻底绕开这条链路。

| 设置 | 默认 | 作用 |
|---|---|---|
| **允许联网搜索** | 开 | 关闭后静答完全离线：不搜网页、不读文献检索结果，只依据对话内容与模型已有知识。 |
| **禁用所有工具（含 skill）** | 关 | 最严格的静答：不能读文件、不能调技能，任何工具调用都被拒绝。 |
| **回答风格提示词** | 空 | 追加到静答的系统提示，例如「先给结论，再列要点，不超过 300 字」。留空使用默认风格。 |

### 开启后保留 / 拒绝的工具

- **保留**：`read`、`read_image`、`glob`、`grep`、`web_search`/`web_fetch`（可关闭）、文献检索与全文读取、会话查询、`ask_user_question`，以及只读的 `office_convert`/`office_render`/`office_recalculate`、`image_generate`/`image_edit`/`sci_draw`/`auto_cite`。
- **拒绝**：写文件/编辑、PowerShell/终端、子代理、工作流、`present`、目标、定时任务、插件管理、`cua_driver`。

### 安装

在 DSH 中：**插件 → 添加插件 → 本地目录**，选择本插件目录；或把 zip 解压后添加该目录。

### 设计说明

- 使用**拒绝清单**（`restrict({ deny })`）而不是允许清单。允许清单必须完全正确，稍有遗漏就会连 `read`、`web_search` 一起误伤（早期版本正是这样隐藏了网页搜索）。拒绝清单漏算只会多挡一个工具。
- `tools.guard()` 按名字模式兜底，覆盖切换后新注册的工具，并且在「禁用所有工具」时拒绝一切调用。
- 不依赖任何 Harness 客户端包：设置控件用原生 React 与 `--dsw-alias-*` 主题变量实现。

### 已知限制

- 设置保存后由 Loader 重新应用本插件，从**下一次模型步骤**起生效。
- 「+」菜单里的 `/quiet` 仍显示英文命令名（菜单标题由宿主写死），常驻按钮是主入口。

## English

A DeepSeek Harness plugin that keeps a session to **answering only**.

- A resident **● 静答 (Quiet)** chip in the composer toggles the mode; it highlights while active.
- `/quiet`, `/quiet on`, `/quiet off` work too; the previous `/answer` spelling still applies.
- State is per-session and survives resume and fork.

**Settings** (Settings → General → Quiet answer):

| Setting | Default | Effect |
|---|---|---|
| Allow web access | on | Off makes the mode fully offline: no web search, no literature search. |
| Disable all tools (incl. skills) | off | Strictest mode: no tool calls at all. |
| Reply style prompt | empty | Appended to the mode's system prompt. |

Design notes: the mode uses a **deny-list** rather than an allow-list — an incomplete allow-list silently removes read tools (an earlier version hid `web_search` this way). A `tools.guard()` covers tools registered after the switch. No Harness Client package is imported.

### License

MIT
