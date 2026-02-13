# 架构文档

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                      用户 (User)                            │
│                    (Telegram/飞书/其他)                      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│              OpenClaw Gateway                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              Agent (AI 助手)                         │   │
│  │  - 接收用户消息                                      │   │
│  │  - 处理任务                                          │   │
│  │  - 回复用户                                          │   │
│  └────────────────────┬────────────────────────────────┘   │
                       │
                       ▼ agent_end 事件
┌─────────────────────────────────────────────────────────────┐
│           Progress Monitor Plugin                           │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  1. 消息收集                                         │   │
│  │     - 获取最近 10 条对话消息                          │   │
│  │     - 格式化对话内容                                  │   │
│  └────────────────────┬────────────────────────────────┘   │
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  2. AI 分析 (Qwen3-Max/GPT-4)                               │
│     - 判断助手是否完成任务                                  │
│     - 判断是否需要通知用户                                  │
│     - 生成通知标题和内容                                    │
└────────────────────┬────────────────────────────────────────┘
                     │
         ┌──────────┴──────────┐
         ▼                     ▼
   需要通知                不需要通知
         │                     │
         ▼                     ▼
┌─────────────────┐    ┌─────────────────┐
│ 3. 发送通知      │    │ 记录日志，跳过  │
│   (Feishu)      │    │                 │
└─────────────────┘    └─────────────────┘
```

## 核心组件

### 1. 事件监听 (Event Listener)

```typescript
api.on("agent_end", async (event) => {
  // 对话结束时触发
});
```

监听 OpenClaw 的 `agent_end` 事件，在每次助手回复后执行分析。

### 2. 消息分析器 (Message Analyzer)

```typescript
async function analyzeConversation(messages: unknown[], api: OpenClawPluginApi)
```

- 提取最近 10 条消息
- 格式化对话文本
- 调用 AI 模型分析

### 3. AI 决策引擎 (AI Decision Engine)

使用大模型（如 Qwen3-Max）分析对话：

**判断标准**：
1. 助手是否完成了任务但未明确告知
2. 助手是否遇到错误但未说明原因
3. 助手是否承诺了操作但未执行
4. 是否达到重要里程碑但未汇报

**输出格式**：
```json
{
  "shouldNotify": true,
  "title": "任务可能已完成",
  "message": "检测到...",
  "priority": "normal"
}
```

### 4. 通知发送器 (Notification Sender)

```typescript
async function sendFeishuNotification(opts, api)
```

- 构建通知内容
- 调用 Feishu 插件发送
- 错误处理和日志记录

### 5. 冷却控制器 (Cooldown Controller)

```typescript
let lastNotifyTime = 0;
const COOLDOWN_MS = 2 * 60 * 1000; // 2 分钟

function checkCooldown(): boolean {
  const now = Date.now();
  return (now - lastNotifyTime) >= COOLDOWN_MS;
}
```

防止频繁通知，保护用户体验。

## 数据流

```
用户消息 → Gateway → Agent → 回复 → agent_end → 
                                    ↓
                              Progress Monitor
                                    ↓
                              消息收集 (10条)
                                    ↓
                              AI 分析 (API调用)
                                    ↓
                              决策 (通知/跳过)
                                    ↓
                              Feishu 通知
                                    ↓
                              用户手机
```

## 配置说明

### 环境变量

| 变量 | 说明 | 示例 |
|------|------|------|
| `FEISHU_USER_ID` | 接收通知的飞书用户ID | `ou_xxx` |
| `AI_PROVIDER` | AI 服务提供商 | `codingplan` |
| `AI_MODEL` | 模型 ID | `qwen3-max-2026-01-23` |
| `COOLDOWN_MS` | 冷却时间(毫秒) | `120000` |

### 时区处理

```typescript
function getLocalHour(): number {
  return (new Date().getUTCHours() + TIMEZONE_OFFSET) % 24;
}
```

支持自定义时区，自动适配夏令时。

## 错误处理

```typescript
try {
  const result = await analyzeConversation(messages, api);
  if (result.shouldNotify) {
    await sendFeishuNotification(result, api);
  }
} catch (err) {
  api.logger.error(`[progress-monitor] Error: ${err}`);
  // 静默失败，不影响主流程
}
```

- AI 调用失败：静默跳过，记录日志
- Feishu 发送失败：记录日志，下次重试
- 解析错误：使用默认值，继续执行

## 性能考虑

1. **异步处理**: 不阻塞主 Agent 流程
2. **超时控制**: AI 调用设置 30 秒超时
3. **消息限制**: 只分析最近 10 条消息
4. **冷却机制**: 避免频繁 API 调用

## 扩展性

### 添加新的通知渠道

```typescript
async function sendNotification(opts, api) {
  // 飞书
  await sendFeishu(opts, api);
  
  // 邮件
  await sendEmail(opts, api);
  
  // Bark
  await sendBark(opts, api);
}
```

### 自定义 AI Prompt

修改 `analyzeConversation` 函数中的 `prompt` 变量，可以：
- 调整判断标准
- 添加新的监控场景
- 修改输出格式

## 安全考虑

1. **API Key 保护**: 不记录敏感信息
2. **消息脱敏**: 日志中不显示完整消息内容
3. **权限控制**: 使用 OpenClaw 的权限系统
4. **速率限制**: 冷却机制防止滥用

## 监控与调试

### 日志输出

```
[progress-monitor] Plugin registered successfully
[progress-monitor] agent_end event received
[progress-monitor] Analyzing 5 messages with AI...
[progress-monitor] AI response received
[progress-monitor] Analysis result: shouldNotify=true
[progress-monitor] Sending Feishu notification: 任务可能已完成
[progress-monitor] Feishu notification sent successfully
```

### 调试模式

在开发环境中设置：
```typescript
const DEBUG = true;

if (DEBUG) {
  api.logger.info(`[progress-monitor] Debug: ${JSON.stringify(result)}`);
}
```

---

**最后更新**: 2026-02-13
