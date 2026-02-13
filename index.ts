import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { emptyPluginConfigSchema } from "openclaw/plugin-sdk";

// ============================================
// 配置区域 - 请根据您的环境修改
// ============================================

// Feishu 通知配置
const FEISHU_USER_ID = "ou_edbf05b0c8de0b3039c6fa82a2f0022a"; // 主人的飞书用户ID

// AI 配置（用于分析对话）
const AI_PROVIDER = "codingplan";
const AI_MODEL = "qwen3-max-2026-01-23";

// 通知冷却时间（毫秒），避免频繁通知
const COOLDOWN_MS = 2 * 60 * 1000; // 2 分钟

// 时区配置（用于判断白天/夜间）
const TIMEZONE_OFFSET = 8; // UTC+8 北京时间

// ============================================
// 以下代码无需修改
// ============================================

let lastNotifyTime = 0;

function getLocalHour(): number {
  return (new Date().getUTCHours() + TIMEZONE_OFFSET) % 24;
}

function isDaytime(): boolean {
  const hour = getLocalHour();
  return hour >= 6 && hour < 21; // 白天 06:00-21:00
}

async function sendFeishuNotification(opts: {
  title: string;
  message: string;
  priority?: "high" | "normal";
}, api: OpenClawPluginApi): Promise<boolean> {
  try {
    api.logger.info(`[progress-monitor] Sending Feishu notification: ${opts.title}`);
    
    // 构建通知内容
    const timeStr = new Date().toLocaleTimeString("zh-CN", { hour12: false });
    const fullMessage = `⏰ ${timeStr}\n📌 ${opts.title}\n\n${opts.message}`;
    
    // 使用 message 工具发送 Feishu 消息
    // 注意：这里通过调用 message 工具来发送
    const result = await api.tools.message({
      action: "send",
      target: FEISHU_USER_ID,
      message: fullMessage,
      channel: "feishu"
    });
    
    if (result) {
      api.logger.info(`[progress-monitor] Feishu notification sent successfully`);
      return true;
    } else {
      api.logger.error(`[progress-monitor] Feishu notification failed`);
      return false;
    }
  } catch (err) {
    api.logger.error(`[progress-monitor] Feishu notification error: ${err}`);
    return false;
  }
}

async function analyzeConversation(messages: unknown[], api: OpenClawPluginApi) {
  // 只取最近 10 条消息
  const recent = messages.slice(-10) as any[];
  
  // 构建对话文本
  const text = recent
    .map((m: any) => {
      const role = m.role === "assistant" ? "助手" : "主人";
      let content = "";
      
      if (m.content === undefined || m.content === null) {
        content = "[空]";
      } else if (typeof m.content === "string") {
        content = m.content.substring(0, 800);
      } else {
        try {
          content = JSON.stringify(m.content).substring(0, 500);
        } catch {
          content = "[无法解析]";
        }
      }
      
      return `${role}: ${content}`;
    })
    .join("\n");

  // 构建分析提示词
  const prompt = `你是一个智能监督助手，需要判断助手是否应该通过 Feishu 通知主人任务进展。

对话内容：
${text}

判断标准（满足任一即需要通知）：
1. ✅ 助手完成了重要任务（如安装完成、配置成功、代码提交等），但没有明确说"已完成"或"成功"
2. ✅ 助手遇到错误或异常，但未清晰说明原因和解决方案
3. ✅ 助手说"正在处理/让我想想/稍等"后，超过多条消息没有后续回复
4. ✅ 助手承诺了某个操作（如"我马上为您重启"），但对话中断
5. ✅ 重要里程碑完成但未主动汇报（如"GitHub 推送成功"、"配置已保存"）
6. ❌ 已经明确说"已完成"并总结了结果
7. ❌ 普通的对话交流（问候、确认、简单问答）
8. ❌ 助手明确拒绝了任务或说明无法完成

请输出 JSON（不要带代码块标记）：
{"shouldNotify":false,"reason":"原因"}
或
{"shouldNotify":true,"title":"简短标题","message":"详细内容","priority":"high|normal"}`;

  api.logger.info(`[progress-monitor] Analyzing ${messages.length} messages with AI...`);
  
  try {
    // 调用 AI 分析
    const result = await api.tools.sessions_spawn({
      task: prompt,
      agentId: "default",
      model: `${AI_PROVIDER}/${AI_MODEL}`,
      runTimeoutSeconds: 30
    });
    
    api.logger.info(`[progress-monitor] AI analysis received`);
    
    // 解析 AI 回复
    if (result && result.output) {
      const output = result.output as string;
      // 提取 JSON
      const jsonMatch = output.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const clean = jsonMatch[0].replace(/```json ?| ?```/g, "").trim();
        const parsed = JSON.parse(clean);
        api.logger.info(`[progress-monitor] Analysis result: shouldNotify=${parsed.shouldNotify}`);
        return parsed;
      }
    }
    
    return { shouldNotify: false, reason: "parse_error" };
  } catch (err) {
    api.logger.error(`[progress-monitor] AI analysis failed: ${err}`);
    return { shouldNotify: false, reason: "analysis_error" };
  }
}

const plugin = {
  id: "progress-monitor",
  name: "Progress Monitor",
  description: "监控 Agent 回复，当检测到任务完成但未通知用户时，自动通过 Feishu 发送提醒",
  configSchema: emptyPluginConfigSchema(),
  
  register(api: OpenClawPluginApi) {
    api.logger.info("[progress-monitor] Plugin registered successfully");
    
    // 监听 agent_end 事件
    api.on("agent_end", async (event) => {
      api.logger.info("[progress-monitor] agent_end event received");
      
      // 检查冷却时间
      const now = Date.now();
      if (now - lastNotifyTime < COOLDOWN_MS) {
        api.logger.info("[progress-monitor] Skipping - cooldown active");
        return;
      }
      
      // 获取对话消息
      const messages = (event.messages || []) as unknown[];
      if (!messages.length) {
        api.logger.info("[progress-monitor] Skipping - no messages");
        return;
      }
      
      // AI 分析对话
      const result: any = await analyzeConversation(messages, api);
      
      // 如果需要通知，发送 Feishu 消息
      if (result?.shouldNotify && result?.title) {
        const ok = await sendFeishuNotification({
          title: result.title,
          message: result.message || "请查看详细对话内容",
          priority: result.priority || "normal"
        }, api);
        
        if (ok) {
          lastNotifyTime = now;
        }
      } else {
        api.logger.info(`[progress-monitor] No notification needed: ${result?.reason || "unknown"}`);
      }
    });
    
    // 可选：监听 cron 事件，用于定时提醒
    api.on("cron_trigger", async (event) => {
      api.logger.info("[progress-monitor] Cron trigger received");
      // 可以在这里添加定时检查逻辑
    });
  },
};

export default plugin;
