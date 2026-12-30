import type {
  TapdAttachmentItem,
  TapdErrorCode,
  TapdTodoItem,
  TapdWorkItemKind,
} from "./tapd-contracts.ts";

export const TAPD_TOKEN_URL =
  "https://www.tapd.cn/personal_settings/index?tab=personal_token";

export const KIND_LABELS: Record<TapdWorkItemKind, string> = {
  story: "需求",
  bug: "缺陷",
  task: "任务",
  board: "看板卡片",
};

export interface KindMeta {
  label: string;
  icon: string;
  tone: "accent" | "bad" | "good" | "muted";
}

export function kindMeta(kind: TapdWorkItemKind): KindMeta {
  switch (kind) {
    case "story":
      return { label: "需求", icon: "Bookmark", tone: "accent" };
    case "bug":
      return { label: "缺陷", icon: "Bug", tone: "bad" };
    case "task":
      return { label: "任务", icon: "CheckSquare", tone: "good" };
    case "board":
      return { label: "看板卡片", icon: "LayoutGrid", tone: "muted" };
  }
}

export function priorityTone(priority: string): "bad" | "warn" | "accent" | "muted" {
  const lower = priority.trim().toLowerCase();
  if (!lower) return "muted";
  if (lower.includes("urgent") || lower.includes("紧急") || lower.includes("致命") || lower.includes("严重")) {
    return "bad";
  }
  if (lower.includes("high") || lower.includes("高")) {
    return "warn";
  }
  if (lower.includes("middle") || lower.includes("medium") || lower.includes("中")) {
    return "accent";
  }
  return "muted";
}

export function formatDateOffset(offsetDays: number, now: Date = new Date()): string {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, "0");
  const day = String(target.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dueDateState(
  due: string,
  todayIso: string = formatDateOffset(0),
): "overdue" | "soon" | "normal" | null {
  const normalized = due.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized) || normalized <= "1970-01-01") {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    return "normal";
  }
  if (normalized < todayIso) {
    return "overdue";
  }
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const soonIso = formatDateOffset(3, new Date(ty, tm - 1, td));
  if (normalized <= soonIso) {
    return "soon";
  }
  return "normal";
}

export function formatRelativeTime(timestampMs: number, now: number = Date.now()): string {
  if (!Number.isFinite(timestampMs)) return "";
  const diffSec = Math.max(0, Math.round((now - timestampMs) / 1000));
  if (diffSec < 60) return "刚刚";
  const minutes = Math.floor(diffSec / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

export function shortModifiedLabel(modified: string, now: number = Date.now()): string {
  const trimmed = modified.trim();
  if (!trimmed) return "";
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(trimmed)
    ? trimmed.replace(" ", "T")
    : trimmed;
  const parsed = Date.parse(isoCandidate);
  if (Number.isFinite(parsed)) {
    const diffDays = (now - parsed) / 86_400_000;
    if (diffDays >= 0 && diffDays < 7) {
      return formatRelativeTime(parsed, now);
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const currentYear = String(new Date(now).getFullYear());
    return trimmed.startsWith(currentYear) ? trimmed.slice(5, 10) : trimmed.slice(0, 10);
  }
  return trimmed.slice(0, 10);
}

export const TYPE_LABELS: Record<string, string> = {
  STORY: "需求",
  BUG: "缺陷",
  TASK: "任务",
  ITEM: "看板卡片",
};

export const STATUS_FALLBACK_LABELS: Partial<
  Record<TapdWorkItemKind, Record<string, string>>
> = {
  task: { open: "未开始", progressing: "进行中", done: "已完成" },
  board: { open: "未完成", done: "已完成" },
};

const OBJECT_ID_PREFIXES: Record<TapdWorkItemKind, string> = {
  story: "R",
  bug: "B",
  task: "T",
  board: "",
};

export function formatObjectId(kind: TapdWorkItemKind, id: string): string {
  return `TAPD-${OBJECT_ID_PREFIXES[kind] ?? ""}${id}`;
}

export function resolveKindLabel(
  kind: TapdWorkItemKind,
  typeLabel?: string | null,
): string {
  if (typeLabel && !["STORY", "BUG", "TASK", "ITEM"].includes(typeLabel)) {
    return typeLabel;
  }
  return KIND_LABELS[typeLabel === "TASK" ? "task" : kind];
}

export function statusText(
  kind: TapdWorkItemKind,
  item: { status: string; statusLabel?: string },
): string {
  return item.statusLabel || STATUS_FALLBACK_LABELS[kind]?.[item.status] || item.status;
}

export const TAPD_ERROR_MESSAGES: Record<TapdErrorCode, string> = {
  credentials: "TAPD 令牌缺失或已失效，请在连接设置中重新验证。",
  permission: "当前 TAPD 账号没有这项操作的权限。",
  conflict: "该工单已变更或当前状态无法流转，请返回列表刷新后重试。",
  "not-found": "工单不存在或已被移动。",
  "rate-limit": "TAPD 请求过于频繁，请稍后再试。",
  unavailable: "暂时无法连接 TAPD，请重试。",
  invalid: "TAPD 返回的数据或表单内容无效。",
  storage: "无法保存 TAPD 连接凭据，请检查宿主机文件权限后重试。",
};

export function tapdErrorMessage(code: TapdErrorCode): string {
  return TAPD_ERROR_MESSAGES[code] ?? "操作失败，请重试。";
}

function originOfUrl(url: string): string | null {
  const match = /^(https?:\/\/[^/?#]+)/i.exec(url);
  return match ? match[1] : null;
}

function resolveCandidateUrl(raw: string, baseUrl?: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) {
    const scheme = baseUrl && /^http:\/\//i.test(baseUrl) ? "http:" : "https:";
    return `${scheme}${trimmed}`;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return null;
  }
  if (!baseUrl) return null;
  const origin = originOfUrl(baseUrl);
  if (!origin) return null;
  if (trimmed.startsWith("/")) {
    return `${origin}${trimmed}`;
  }
  const baseNoHash = baseUrl.split(/[?#]/, 1)[0];
  const lastSlash = baseNoHash.lastIndexOf("/");
  const dir = lastSlash >= origin.length ? baseNoHash.slice(0, lastSlash + 1) : `${origin}/`;
  return `${dir}${trimmed}`;
}

export function safeExternalUrl(url: string | null | undefined, baseUrl?: string): string | null {
  if (!url?.trim()) return null;
  const candidate = resolveCandidateUrl(url, baseUrl);
  if (!candidate) return null;
  try {
    const target = new URL(candidate);
    if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
      return null;
    }
    return target.href;
  } catch {
    return null;
  }
}

export function tapdStoryWebUrl(projectId: string, storyId: string): string {
  return `https://www.tapd.cn/tapd_fe/${projectId}/story/detail/${storyId}`;
}

export function tapdItemWebUrl(
  projectId: string,
  kind: TapdWorkItemKind,
  id: string,
): string {
  if (kind === "board") {
    return `https://www.tapd.cn/${projectId}/board`;
  }
  return `https://www.tapd.cn/tapd_fe/${projectId}/${kind}/detail/${id}`;
}

export function parseObjectIdFilter(
  raw: string,
): { kind?: TapdWorkItemKind; id: string } | null {
  const trimmed = raw.trim();
  const match = /^TAPD-([RBT])?([1-9]\d{0,29})$/i.exec(trimmed);
  if (!match) return null;
  const prefix = match[1]?.toUpperCase();
  const kind: TapdWorkItemKind | undefined =
    prefix === "R" ? "story" : prefix === "B" ? "bug" : prefix === "T" ? "task" : undefined;
  return { kind, id: match[2] };
}

export function formatAttachmentSnapshot(item: TapdTodoItem): TapdAttachmentItem {
  const objectId = formatObjectId(item.kind, item.id);
  const kindLabel = resolveKindLabel(item.kind, item.typeLabel);
  const status = statusText(item.kind, item);
  const url = tapdItemWebUrl(item.project.id, item.kind, item.id);
  const subtitleParts = [item.project.name, kindLabel, status].filter(Boolean);
  const lines = [
    `## ${objectId} ${item.title}`,
    `- 项目: ${item.project.name} (${item.project.id})`,
    `- 类型: ${kindLabel}`,
    status ? `- 状态: ${status}` : "",
    item.priority ? `- 优先级: ${item.priority}` : "",
    item.due ? `- 预计结束: ${item.due}` : "",
    item.modified ? `- 最近更新: ${item.modified}` : "",
    `- 链接: ${url}`,
  ].filter(Boolean);

  return {
    id: `${item.project.id}/${item.kind}/${item.id}`,
    identifier: objectId,
    title: item.title,
    subtitle: subtitleParts.join(" · "),
    url,
    text: lines.join("\n"),
    resourceType: `tapd.${item.kind}`,
  };
}
