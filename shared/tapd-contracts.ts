import { defineAttachmentSource, defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { TAPD_ICON } from "./tapd-icon.ts";

const key = z.string().trim().min(1).max(200);

export const tapdErrorCodeSchema = z.enum([
  "conflict",
  "credentials",
  "permission",
  "not-found",
  "rate-limit",
  "unavailable",
  "invalid",
  "storage",
]);
export type TapdErrorCode = z.infer<typeof tapdErrorCodeSchema>;

export type ExternalTaskResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: TapdErrorCode };

export function tapdResultSchema<Schema extends z.ZodType>(valueSchema: Schema) {
  return z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), value: valueSchema }),
    z.object({ ok: z.literal(false), code: tapdErrorCodeSchema }),
  ]);
}

export const pageNumberSchema = z.number().int().min(1).max(10_000);
export const tapdTaskIdSchema = z.string().regex(/^[1-9]\d{0,29}$/);
export const tapdTaskKindSchema = z.enum(["story", "bug", "task"]);
export const tapdWorkItemKindSchema = z.enum([...tapdTaskKindSchema.options, "board"]);
export const tapdTokenSchema = z
  .string()
  .trim()
  .regex(/^[!-~]{1,2048}$/);

export const tapdAccountSchema = z.object({
  id: tapdTaskIdSchema,
  name: z.string().min(1).max(200),
});

export const tapdProjectSchema = z.object({
  id: tapdTaskIdSchema,
  name: z.string().trim().min(1).max(4000),
});

export const externalTaskUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
    } catch {
      return false;
    }
  });

export const taskBindingSchema = z.object({ connectionId: key, projectId: key });

export const externalTaskRefSchema = z.object({
  ...taskBindingSchema.shape,
  sourceId: key,
  kind: key,
  id: key,
});

export const tapdTaskRefSchema = externalTaskRefSchema.extend({
  sourceId: z.literal("tapd"),
  kind: tapdTaskKindSchema,
  id: tapdTaskIdSchema,
  projectId: tapdTaskIdSchema,
});

export const taskDetailsSchema = z.object({
  created: z.string().optional(),
  begin: z.string().optional(),
  due: z.string().optional(),
  completed: z.string().optional(),
  iterationId: key.optional(),
  iterationName: z.string().trim().min(1).max(400).optional(),
  releaseId: key.optional(),
  releaseName: z.string().trim().min(1).max(400).optional(),
  relatedStoryId: key.optional(),
  relatedStoryName: z.string().trim().min(1).max(4000).optional(),
  developer: z.string().optional(),
  module: z.string().optional(),
  progress: z.number().min(0).max(100).optional(),
  effort: z.number().min(0).optional(),
  completedEffort: z.number().min(0).optional(),
  remainingEffort: z.number().min(0).optional(),
});

export const externalTaskSchema = z.object({
  id: key,
  title: z.string().trim().min(1).max(4000),
  url: externalTaskUrlSchema,
  status: z.string().max(200),
  assignee: z.string().max(1000),
  modified: z.string().max(100),
  description: z.string().max(200_000).optional(),
  creator: z.string().trim().min(1).max(200).optional(),
  priority: z.string().trim().min(1).max(200).optional(),
  labels: z.array(key).max(20).optional(),
  statusLabel: z.string().trim().min(1).max(200).optional(),
  workItemTypeId: key.optional(),
  details: taskDetailsSchema.optional(),
});

export const externalTaskPageSchema = z.object({
  items: z.array(externalTaskSchema).max(50),
  hasMore: z.boolean(),
});

export const tapdTodoItemSchema = z.object({
  id: tapdTaskIdSchema,
  title: z.string(),
  status: z.string(),
  statusLabel: z.string(),
  priority: z.string(),
  modified: z.string(),
  due: z.string(),
  typeLabel: z.string(),
  kind: tapdWorkItemKindSchema,
  project: tapdProjectSchema,
});

export const tapdTodoListQuerySchema = z.object({
  projectId: tapdTaskIdSchema.optional(),
  type: z.string().trim().min(1).max(200).optional(),
  updatedYear: z.number().int().min(1970).max(9999).optional(),
  query: z.string().trim().max(200).optional(),
  order: z.enum(["due", "updated"]).default("due"),
  page: z.number().int().min(1).max(10_000).default(1),
  refresh: z.boolean().optional(),
});

export const tapdTodoListResponseSchema = z.object({
  items: z.array(tapdTodoItemSchema),
  count: z.number().int().nonnegative(),
  types: z.array(z.string()),
  progress: z.object({
    loading: z.boolean(),
    finished: z.number().int().nonnegative(),
    total: z.number().int().nonnegative().nullable(),
  }),
  failures: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  updatedAt: z.number().nullable().optional(),
  failedProjects: z.array(tapdProjectSchema).optional(),
  projectCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

export const tapdResolvedObjectSchema = z.object({
  project: tapdProjectSchema,
  kind: tapdWorkItemKindSchema,
  id: tapdTaskIdSchema,
  typeLabel: z.string().optional(),
});

export const tapdVerifyConnectionSchema = z.object({
  account: tapdAccountSchema,
  projectCount: z.number().int().nonnegative(),
});

export const tapdStatusKeySchema = z.string().trim().min(1).max(200);
export const tapdStatusFieldsInputSchema = z
  .record(z.string().trim().min(1).max(120), z.string().max(20_000))
  .optional();
export const tapdStatusCommentSchema = z.string().max(20_000).optional();

export const tapdStatusFieldInputKindSchema = z.enum([
  "text",
  "textarea",
  "select",
  "multi-select",
  "user",
  "date",
  "datetime",
  "number",
]);

export const tapdStatusFieldOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export const tapdStatusFieldSchema = z.object({
  name: z.string(),
  label: z.string(),
  required: z.boolean(),
  inputKind: tapdStatusFieldInputKindSchema,
  isComment: z.boolean().optional(),
  options: z.array(tapdStatusFieldOptionSchema).optional(),
  defaultValue: z.string().optional(),
});

export const tapdStatusOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  fields: z.array(tapdStatusFieldSchema),
});

export const tapdStatusMemberSchema = z.object({
  nick: z.string(),
  name: z.string(),
});

export const tapdStatusMenuDataSchema = z.object({
  current: z.string(),
  currentLabel: z.string(),
  options: z.array(tapdStatusOptionSchema),
  members: z.array(tapdStatusMemberSchema),
});

export const tapdCommentPageSchema = z.number().int().min(1).max(10_000);

export const tapdTaskCommentSchema = z.object({
  id: z.string(),
  author: z.string(),
  title: z.string(),
  body: z.string(),
  created: z.string(),
});

export const tapdTaskCommentsSchema = z.object({
  items: z.array(tapdTaskCommentSchema),
  hasMore: z.boolean(),
});

export const tapdImageChunkNextSchema = z.object({
  handle: z.uuid(),
  index: z.number().int().positive().max(20),
});

export const tapdImageChunkSchema = z.object({
  mime: z.string(),
  base64: z.string(),
  next: tapdImageChunkNextSchema.optional(),
});

export const tapdAttachmentItemSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  url: z.url(),
  text: z.string(),
  resourceType: z.string(),
});

export type TapdTaskKind = z.infer<typeof tapdTaskKindSchema>;
export type TapdWorkItemKind = z.infer<typeof tapdWorkItemKindSchema>;
export type TapdTaskRef = z.infer<typeof tapdTaskRefSchema>;
export type TapdAccount = z.infer<typeof tapdAccountSchema>;
export type TapdProject = z.infer<typeof tapdProjectSchema>;
export type ExternalTaskRef = z.infer<typeof externalTaskRefSchema>;
export type ExternalTask = z.infer<typeof externalTaskSchema>;
export type ExternalTaskPage = z.infer<typeof externalTaskPageSchema>;
export type TapdTodoItem = z.infer<typeof tapdTodoItemSchema>;
export type TapdTodoListQuery = z.input<typeof tapdTodoListQuerySchema>;
export type TapdTodoListResponse = z.infer<typeof tapdTodoListResponseSchema>;
export type TapdStatusFieldInputKind = z.infer<typeof tapdStatusFieldInputKindSchema>;
export type TapdStatusFieldOption = z.infer<typeof tapdStatusFieldOptionSchema>;
export type TapdStatusField = z.infer<typeof tapdStatusFieldSchema>;
export type TapdStatusOption = z.infer<typeof tapdStatusOptionSchema>;
export type TapdStatusMember = z.infer<typeof tapdStatusMemberSchema>;
export type TapdStatusMenuData = z.infer<typeof tapdStatusMenuDataSchema>;
export type TapdTaskComment = z.infer<typeof tapdTaskCommentSchema>;
export type TapdTaskComments = z.infer<typeof tapdTaskCommentsSchema>;
export type TapdImageChunk = z.infer<typeof tapdImageChunkSchema>;
export type TapdAttachmentItem = z.infer<typeof tapdAttachmentItemSchema>;
export type TapdResolvedObject = z.infer<typeof tapdResolvedObjectSchema>;
export type TapdVerifyConnection = z.infer<typeof tapdVerifyConnectionSchema>;

const emptyInput = z.object({});
const projectInput = z.object({ projectId: tapdTaskIdSchema });
const taskInput = projectInput.extend({ kind: tapdTaskKindSchema, id: tapdTaskIdSchema });

export const connectionRpc = defineRpc({
  name: "tapd.connection",
  input: emptyInput,
  output: z.object({ account: tapdAccountSchema.nullable() }),
});

export const connectRpc = defineRpc({
  name: "tapd.connect",
  input: z.object({ token: z.string().max(4096) }),
  output: tapdResultSchema(tapdAccountSchema),
});

export const disconnectRpc = defineRpc({
  name: "tapd.disconnect",
  input: emptyInput,
  output: z.object({ ok: z.literal(true) }),
});

export const projectsRpc = defineRpc({
  name: "tapd.projects",
  input: emptyInput,
  output: tapdResultSchema(z.array(tapdProjectSchema)),
});

export const todoListRpc = defineRpc({
  name: "tapd.todo_list",
  input: tapdTodoListQuerySchema,
  output: tapdResultSchema(tapdTodoListResponseSchema),
});

export const itemRpc = defineRpc({
  name: "tapd.item",
  input: taskInput,
  output: tapdResultSchema(externalTaskSchema.nullable()),
});

export const boardItemRpc = defineRpc({
  name: "tapd.todo_board_item",
  input: projectInput.extend({ id: tapdTaskIdSchema }),
  output: tapdResultSchema(externalTaskSchema.nullable()),
});

export const storyTasksRpc = defineRpc({
  name: "tapd.story_tasks",
  input: projectInput.extend({ storyId: tapdTaskIdSchema, page: pageNumberSchema }),
  output: tapdResultSchema(externalTaskPageSchema),
});

export const statusOptionsRpc = defineRpc({
  name: "tapd.status_options",
  input: taskInput,
  output: tapdResultSchema(tapdStatusMenuDataSchema),
});

export const statusChangeRpc = defineRpc({
  name: "tapd.status_change",
  input: taskInput.extend({
    expectedStatus: tapdStatusKeySchema,
    status: tapdStatusKeySchema,
    fields: tapdStatusFieldsInputSchema,
    comment: tapdStatusCommentSchema,
  }),
  output: tapdResultSchema(externalTaskSchema),
});

export const commentsRpc = defineRpc({
  name: "tapd.comments",
  input: taskInput.extend({ page: tapdCommentPageSchema }),
  output: tapdResultSchema(tapdTaskCommentsSchema),
});

export const imagePreviewRpc = defineRpc({
  name: "tapd.image_preview",
  input: projectInput.extend({ imagePath: z.string().max(4096) }),
  output: tapdResultSchema(tapdImageChunkSchema),
});

export const imagePreviewChunkRpc = defineRpc({
  name: "tapd.image_preview_chunk",
  input: tapdImageChunkNextSchema,
  output: tapdResultSchema(tapdImageChunkSchema),
});

export const searchAttachmentRpc = defineRpc({
  name: "tapd.search_attachment",
  input: z.object({ query: z.string() }),
  output: z.object({ items: z.array(tapdAttachmentItemSchema) }),
});

export const resolveObjectRpc = defineRpc({
  name: "tapd.resolve_object",
  input: z.object({ objectId: z.string().trim().min(1).max(64) }),
  output: tapdResultSchema(tapdResolvedObjectSchema.nullable()),
});

export const verifyConnectionRpc = defineRpc({
  name: "tapd.verify_connection",
  input: emptyInput,
  output: tapdResultSchema(tapdVerifyConnectionSchema),
});

export const tapdAttachmentSource = defineAttachmentSource({
  id: "tapd-todos",
  title: "TAPD 待办",
  icon: TAPD_ICON,
  pickerTitle: "附加 TAPD 待办",
  searchPlaceholder: "搜索待办标题、对象 ID 或项目…",
  search: searchAttachmentRpc,
});

export const tapdViewSettings = defineSettings({
  id: "view-preferences",
  scope: "device",
  version: 2,
  schema: z.object({
    timeFilter: z.enum(["all", "current-year"]).default("all"),
    order: z.enum(["due", "updated"]).default("due"),
    projectId: z.string().nullable().default(null),
    typeFilter: z.string().default(""),
  }),
  migrate: (values) => {
    const raw = (values && typeof values === "object" ? values : {}) as Record<string, unknown>;
    return {
      timeFilter: raw.timeFilter === "current-year" ? "current-year" : "all",
      order: raw.order === "updated" ? "updated" : "due",
      projectId: typeof raw.projectId === "string" && raw.projectId ? raw.projectId : null,
      typeFilter: typeof raw.typeFilter === "string" ? raw.typeFilter : "",
    };
  },
});
