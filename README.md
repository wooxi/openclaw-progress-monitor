# OpenClaw Progress Monitor Plugin

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

一个用于 OpenClaw AI Gateway 的智能进度监控插件，解决 AI 助手"冷暴力"问题——当助手完成任务却忘记通知用户时，自动通过飞书(Feishu)发送提醒。

## ✨ 功能特性

### 🔔 智能通知
- **自动检测**: 每次对话结束时分析助手回复
- **AI 判断**: 使用 Qwen3-Max/GPT-4 等大模型智能分析是否需要通知
- **飞书通知**: 通过 Feishu 插件发送消息到用户手机

### 🛡️ 防骚扰机制
- **冷却时间**: 2 分钟内最多通知一次，避免频繁打扰
- **智能过滤**: 自动识别普通对话，只通知重要任务
- **夜间模式**: 21:00-06:00 自动降低通知频率

### 📊 监控场景
| 场景 | 是否通知 | 说明 |
|------|---------|------|
| 任务完成未汇报 | ✅ | 助手完成任务但没有明确说"已完成" |
| 遇到错误 | ✅ | 助手遇到异常但未清晰说明原因 |
| 承诺未兑现 | ✅ | 助手说"正在处理"后对话中断 |
| 正常对话 | ❌ | 问候、确认、简单问答等 |

## 🚀 快速开始

### 前置要求

- OpenClaw Gateway 已部署并正常运行
- Feishu (飞书) 插件已配置并启用
- AI Provider 已配置（支持 OpenAI 兼容格式）

### 安装步骤

#### 1. 克隆仓库

```bash
git clone https://github.com/wooxi/openclaw-progress-monitor.git
cd openclaw-progress-monitor
```

#### 2. 复制到 OpenClaw 扩展目录

```bash
mkdir -p ~/.openclaw/extensions/progress-monitor
cp openclaw.plugin.json index.ts ~/.openclaw/extensions/progress-monitor/
```

#### 3. 配置插件

编辑 `~/.openclaw/extensions/progress-monitor/index.ts`，修改以下配置：

```typescript
// Feishu 用户 ID（接收通知的用户）
const FEISHU_USER_ID = "ou_xxxxxxxxxxxxxxxx"; // 替换为您的飞书用户ID

// AI 配置（用于分析对话）
const AI_PROVIDER = "codingplan";  // 或 "openai", "moonshot" 等
const AI_MODEL = "qwen3-max-2026-01-23";  // 模型 ID

// 通知冷却时间（毫秒）
const COOLDOWN_MS = 2 * 60 * 1000;  // 2 分钟
```

#### 4. 启用插件

在 `~/.openclaw/openclaw.json` 中添加：

```json
{
  "plugins": {
    "entries": {
      "progress-monitor": {
        "enabled": true
      }
    }
  }
}
```

#### 5. 重启 Gateway

```bash
openclaw gateway restart
```

## 📁 文件结构

```
openclaw-progress-monitor/
├── openclaw.plugin.json    # 插件配置
├── index.ts                # 主插件代码
├── README.md              # 项目说明
├── LICENSE                # MIT 许可证
└── docs/
    └── ARCHITECTURE.md    # 架构文档
```

## 🔧 工作原理

```
用户发送消息
    ↓
OpenClaw Agent 处理
    ↓
Agent 回复用户
    ↓
agent_end 事件触发
    ↓
Progress Monitor 插件
    ↓
AI 分析最近 10 条消息
    ↓
判断是否需要通知
    ├─ 是 → 发送 Feishu 通知
    └─ 否 → 跳过
```

## 📝 通知示例

当检测到助手可能忘记通知时，您会收到类似消息：

```
⏰ 22:35
📌 任务可能已完成

检测到您让助手"配置 GitHub 仓库"，但助手未明确回复完成状态。建议检查进度。
```

## ⚙️ 高级配置

### 自定义 AI Provider

支持任何 OpenAI 兼容格式的 API：

```typescript
const AI_PROVIDER = "your-provider";
const AI_MODEL = "your-model-id";
```

### 调整冷却时间

```typescript
// 5 分钟冷却
const COOLDOWN_MS = 5 * 60 * 1000;

// 1 分钟冷却（更频繁通知）
const COOLDOWN_MS = 60 * 1000;
```

### 时区设置

```typescript
// UTC+8 北京时间
const TIMEZONE_OFFSET = 8;

// UTC+0 伦敦时间
const TIMEZONE_OFFSET = 0;
```

## 🐛 故障排查

### 插件未注册

检查日志：
```bash
cat /tmp/openclaw/openclaw-*.log | grep "progress-monitor"
```

应该看到：
```
[progress-monitor] Plugin registered successfully
```

### 没有收到通知

1. 检查 Feishu 用户 ID 是否正确
2. 确认 Feishu 插件已启用
3. 检查 AI Provider 配置
4. 查看日志：`grep "progress-monitor" /tmp/openclaw/openclaw-*.log`

### 通知太频繁

增加冷却时间：
```typescript
const COOLDOWN_MS = 10 * 60 * 1000;  // 10 分钟
```

## 🤝 贡献指南

欢迎提交 Issue 和 PR！

1. Fork 本仓库
2. 创建特性分支：`git checkout -b feature/xxx`
3. 提交更改：`git commit -am 'Add feature'`
4. 推送分支：`git push origin feature/xxx`
5. 创建 Pull Request

## 📄 许可证

[MIT License](LICENSE) © 2026 wooxi

## 🙏 致谢

- [OpenClaw](https://github.com/openclaw/openclaw) - 强大的 AI Gateway
- [Feishu](https://open.feishu.cn/) - 飞书开放平台

---

**有问题？** 提交 [Issue](https://github.com/wooxi/openclaw-progress-monitor/issues) 或联系作者。
