import type {
  ExternalTaskResult,
  TapdErrorCode,
  TapdTaskKind,
} from "../shared/tapd-contracts";
import { tapdErrorMessage } from "../shared/tapd-helpers";

export class TapdRpcError extends Error {
  readonly code: TapdErrorCode;

  constructor(code: TapdErrorCode) {
    super(tapdErrorMessage(code));
    this.name = "TapdRpcError";
    this.code = code;
  }
}

export function unwrapTapdResult<T>(result: ExternalTaskResult<T>): T {
  if (!result.ok) {
    throw new TapdRpcError(result.code);
  }
  return result.value;
}

export function errorMessage(error: unknown): string {
  if (error instanceof TapdRpcError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "操作失败，请重试。";
}

export function limiter(limit: number): <T>(job: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (job) => {
    if (active >= limit) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      active += 1;
    }
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

export const imagePreviewQueue = limiter(1);

export interface TodoFilterKey {
  projectId: string;
  type: string;
  updatedYear: number | undefined;
  order: "due" | "updated";
  query: string;
}

export const tapdKeys = {
  host: (hostId: string) => ["tapd", hostId] as const,
  connection: (hostId: string) => ["tapd", hostId, "connection"] as const,
  verifyConnection: (hostId: string) => ["tapd", hostId, "verify-connection"] as const,
  resolveObject: (hostId: string, objectId: string) =>
    ["tapd", hostId, "resolve-object", objectId.toUpperCase()] as const,
  projects: (hostId: string) => ["tapd", hostId, "projects"] as const,
  todos: (hostId: string, filters: TodoFilterKey) =>
    ["tapd", hostId, "todos", filters] as const,
  item: (hostId: string, projectId: string, kind: string, id: string) =>
    ["tapd", hostId, "item", projectId, kind, id] as const,
  storyTasks: (hostId: string, projectId: string, storyId: string) =>
    ["tapd", hostId, "story-tasks", projectId, storyId] as const,
  comments: (hostId: string, projectId: string, kind: TapdTaskKind, id: string) =>
    ["tapd", hostId, "comments", projectId, kind, id] as const,
  statusOptions: (hostId: string, projectId: string, kind: TapdTaskKind, id: string) =>
    ["tapd", hostId, "status-options", projectId, kind, id] as const,
  image: (hostId: string, projectId: string, imagePath: string) =>
    ["tapd", hostId, "image", projectId, imagePath] as const,
};
