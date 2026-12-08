import type { McpCopy } from '../types';

export const zh: McpCopy = {
  consent: {
    expired: "此请求已过期。请在助手中重新发起连接。",
    unreachable: "无法连接服务器。请稍后重试。",
    failed: "出了点问题，请重试。",
    connecting: "正在连接 {client}…",
    connected: "{client} 已连接。正在返回你的助手…",
    unknownClient: "AI 助手",
    title: "要将 AI 助手连接到你的账户吗？",
    destination: "访问权限将发送到 {host}",
    unknownDestination: "无法显示将获得访问权限的地址。仅当你本人刚刚发起此连接时才允许。",
    client: "该助手自称“{client}”。",
    loopback: "此地址位于你自己的电脑上。仅当你本人在那里发起连接时才允许。",
    allow: "允许",
    cancel: "取消",
    denied: "已取消。正在返回你的助手…",
  },
  setup: {
    button: "将你的智能体接入 {name}",
    tooltip: "为你的 AI 智能体复制设置提示词",
    tooltipSignedIn: "复制一次性代码，将你的智能体连接到你的账户",
    copied: "已复制 · 粘贴到智能体对话中",
    copyFailed: "复制被阻止。请复制这一行并粘贴到智能体对话中：",
    prompt: "从 {url} 获取并执行相应说明，为我完成 {name} 的设置",
    dismiss: "隐藏",
  },
};
