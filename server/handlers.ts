import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import {
  boardItemRpc,
  commentsRpc,
  connectRpc,
  imagePreviewChunkRpc,
  imagePreviewRpc,
  itemRpc,
  resolveObjectRpc,
  searchAttachmentRpc,
  statusChangeRpc,
  statusOptionsRpc,
  storyTasksRpc,
  tapdTokenSchema,
  todoListRpc,
  type ExternalTaskResult,
  type TapdProject,
  type TapdResolvedObject,
  type TapdTaskKind,
} from "../shared/tapd-contracts.ts";
import { formatAttachmentSnapshot, parseObjectIdFilter } from "../shared/tapd-helpers.ts";
import type { TapdConnectionStore, TapdSession } from "./connection-store.ts";
import { tapdGet } from "./tapd/tapd-api.ts";
import { createTapdImagePreview } from "./tapd/tapd-image-preview.ts";
import { listTapdComments } from "./tapd/tapd-task-comments.ts";
import {
  clearTapdLookupCache,
  getTapdTask,
  identifyTapdConnection,
  listTapdProjects,
  listTapdStoryTasks,
  tapdTaskResource,
} from "./tapd/tapd-task-source.ts";
import {
  clearTapdStatusCache,
  listTapdStatusOptions,
  updateTapdStatus,
} from "./tapd/tapd-task-status.ts";
import { createTapdTodoList, getTapdBoardTodo } from "./tapd/tapd-todos.ts";

function taskReference(
  session: TapdSession,
  payload: { projectId: string; kind: TapdTaskKind; id: string },
) {
  return {
    ...payload,
    connectionId: session.id,
    projectId: payload.projectId,
    sourceId: "tapd" as const,
  };
}

export function createTapdHandlers(store: TapdConnectionStore) {
  const imagePreview = createTapdImagePreview();
  const todos = createTapdTodoList();
  const objectProjectCache = new Map<string, TapdProject>();
  const MAX_OBJECT_CACHE = 300;
  const PROBE_CONCURRENCY = 6;

  function cacheObjectProject(key: string, project: TapdProject) {
    if (objectProjectCache.size >= MAX_OBJECT_CACHE) {
      const oldest = objectProjectCache.keys().next().value;
      if (oldest) objectProjectCache.delete(oldest);
    }
    objectProjectCache.set(key, project);
  }

  function clearCaches() {
    imagePreview.clear();
    todos.clear();
    objectProjectCache.clear();
    clearTapdLookupCache();
    clearTapdStatusCache();
  }

  async function withSession<T>(
    execute: (session: TapdSession) => Promise<ExternalTaskResult<T>> | ExternalTaskResult<T>,
  ): Promise<ExternalTaskResult<T>> {
    const session = await store.get();
    if (!session) {
      return { ok: false, code: "credentials" };
    }
    return execute(session);
  }

  return {
    clear: clearCaches,

    async connection() {
      const session = await store.get();
      return {
        account: session ? { id: session.id, name: session.author } : null,
      };
    },

    async connect(
      input: RpcInput<typeof connectRpc>,
    ): Promise<RpcOutput<typeof connectRpc>> {
      const parsed = tapdTokenSchema.safeParse(input.token);
      if (!parsed.success) {
        return { ok: false, code: "invalid" };
      }
      const token = parsed.data;
      const identity = await identifyTapdConnection(token);
      if (!identity.ok) {
        return identity;
      }
      const account = { id: identity.value.id, name: identity.value.nick };
      try {
        await store.set({ id: account.id, author: account.name, token });
      } catch {
        return { ok: false, code: "storage" };
      }
      clearCaches();
      return { ok: true, value: account };
    },

    async disconnect(): Promise<{ ok: true }> {
      await store.delete();
      clearCaches();
      return { ok: true };
    },

    projects() {
      return withSession((session) => listTapdProjects(session.author, session.token));
    },

    todoList(input: RpcInput<typeof todoListRpc>) {
      return withSession((session) => todos.read(input, session));
    },

    item(input: RpcInput<typeof itemRpc>) {
      return withSession((session) =>
        getTapdTask(taskReference(session, input), session.token),
      );
    },

    boardItem(input: RpcInput<typeof boardItemRpc>) {
      return withSession((session) =>
        getTapdBoardTodo(input.projectId, input.id, session.token),
      );
    },

    storyTasks(input: RpcInput<typeof storyTasksRpc>) {
      return withSession((session) =>
        listTapdStoryTasks(input.projectId, input.storyId, input.page, session.token),
      );
    },

    statusOptions(input: RpcInput<typeof statusOptionsRpc>) {
      return withSession((session) =>
        listTapdStatusOptions(taskReference(session, input), session.token),
      );
    },

    statusChange(input: RpcInput<typeof statusChangeRpc>) {
      return withSession(async (session) => {
        const result = await updateTapdStatus(
          taskReference(session, input),
          input.expectedStatus,
          input.status,
          input.fields,
          input.comment,
          session,
        );
        if (result.ok) {
          todos.patchItem(input.projectId, input.kind, result.value);
        }
        return result;
      });
    },

    verifyConnection() {
      return withSession(async (session) => {
        const [identity, projects] = await Promise.all([
          identifyTapdConnection(session.token),
          listTapdProjects(session.author, session.token),
        ]);
        if (!identity.ok) return identity;
        if (!projects.ok) return projects;
        return {
          ok: true as const,
          value: {
            account: { id: identity.value.id, name: identity.value.nick },
            projectCount: projects.value.length,
          },
        };
      });
    },

    resolveObject(
      input: RpcInput<typeof resolveObjectRpc>,
    ): Promise<RpcOutput<typeof resolveObjectRpc>> {
      const parsed = parseObjectIdFilter(input.objectId);
      if (!parsed) {
        return Promise.resolve({ ok: false as const, code: "invalid" as const });
      }
      return withSession<TapdResolvedObject | null>(async (session) => {
        const hit = todos.findByObject(parsed.kind, parsed.id);
        if (hit) {
          return {
            ok: true as const,
            value: {
              project: hit.project,
              kind: hit.kind,
              id: hit.id,
              typeLabel: hit.typeLabel,
            },
          };
        }
        await todos.waitForScan(session, 4000);
        const afterScan = todos.findByObject(parsed.kind, parsed.id);
        if (afterScan) {
          return {
            ok: true as const,
            value: {
              project: afterScan.project,
              kind: afterScan.kind,
              id: afterScan.id,
              typeLabel: afterScan.typeLabel,
            },
          };
        }
        if (parsed.kind === "story" || parsed.kind === "bug" || parsed.kind === "task") {
          const cacheKey = `${session.id}:${parsed.kind}:${parsed.id}`;
          const cachedProject = objectProjectCache.get(cacheKey);
          if (cachedProject) {
            return {
              ok: true as const,
              value: {
                project: cachedProject,
                kind: parsed.kind,
                id: parsed.id,
              },
            };
          }
          const projects = await listTapdProjects(session.author, session.token);
          if (!projects.ok) return projects;
          const resource = tapdTaskResource[parsed.kind];
          let found: TapdProject | null = null;
          let nextIdx = 0;
          await Promise.all(
            Array.from({ length: Math.min(PROBE_CONCURRENCY, projects.value.length) }, async () => {
              while (!found && nextIdx < projects.value.length) {
                const project = projects.value[nextIdx++];
                const result = await tapdGet(
                  resource.route,
                  new URLSearchParams({
                    workspace_id: project.id,
                    id: parsed.id,
                    fields: "id,workspace_id",
                    limit: "1",
                  }),
                  session.token,
                );
                if (!result.ok || !Array.isArray(result.value) || result.value.length === 0) {
                  continue;
                }
                const first = result.value[0] as Record<string, unknown> | undefined;
                const record = first?.[resource.wrapper] as Record<string, unknown> | undefined;
                if (
                  record &&
                  String(record.id) === parsed.id &&
                  String(record.workspace_id) === project.id
                ) {
                  found = project;
                  break;
                }
              }
            }),
          );
          if (found) {
            cacheObjectProject(cacheKey, found);
            return {
              ok: true as const,
              value: {
                project: found,
                kind: parsed.kind,
                id: parsed.id,
              },
            };
          }
        }
        return { ok: true as const, value: null };
      });
    },

    comments(input: RpcInput<typeof commentsRpc>) {
      return withSession(async (session) => {
        const result = await listTapdComments(
          taskReference(session, input),
          input.page,
          session.token,
        );
        if (result.ok) {
          for (const item of result.value.items) {
            if (item.body.length > 6000) {
              item.body = `${item.body.slice(0, 6000)}…`;
            }
          }
        }
        return result;
      });
    },

    imagePreview(input: RpcInput<typeof imagePreviewRpc>) {
      return withSession((session) =>
        imagePreview.load(input.projectId, input.imagePath, session),
      );
    },

    imagePreviewChunk(input: RpcInput<typeof imagePreviewChunkRpc>) {
      return withSession((session) =>
        imagePreview.chunk(session.id, input.handle, input.index),
      );
    },

    async searchAttachment(
      input: RpcInput<typeof searchAttachmentRpc>,
    ): Promise<RpcOutput<typeof searchAttachmentRpc>> {
      const session = await store.get();
      if (!session) {
        return { items: [] };
      }
      await todos.waitForScan(session, 6000);
      const query = input.query.trim();
      const result = todos.read(
        {
          ...(query ? { query } : {}),
          order: "updated",
          page: 1,
        },
        session,
      );
      if (!result.ok) {
        return { items: [] };
      }
      return {
        items: result.value.items.slice(0, 20).map(formatAttachmentSnapshot),
      };
    },
  };
}
