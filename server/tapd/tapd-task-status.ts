import * as z from 'zod'
import type {
  ExternalTask,
  ExternalTaskResult,
  TapdStatusField,
  TapdStatusFieldInputKind,
  TapdStatusFieldOption,
  TapdStatusMember,
  TapdStatusMenuData,
  TapdTaskRef
} from '../../shared/tapd-contracts.ts'
import { tapdGet, tapdPost } from './tapd-api.ts'
import { getTapdTask, tapdTaskResource } from './tapd-task-source.ts'

const statusKey = z.string().trim().min(1).max(200)
const labelsSchema = z.record(statusKey, statusKey)
const taskStatusSchema = z.object({ status: z.object({ options: labelsSchema }) })
const appendFieldSchema = z.object({
  DBModel: z.string().trim().max(100).nullish(),
  FieldName: z.string().trim().min(1).max(120).nullish(),
  Notnull: z.enum(['yes', 'no']).default('no'),
  Sort: z.union([z.number(), z.string()]).nullish()
})
const transitionSchema = z.object({
  StepPrevious: statusKey,
  StepNext: statusKey,
  Appendfield: z.array(appendFieldSchema).nullish()
})
const transitionsSchema = z.union([z.array(transitionSchema).max(2000), transitionSchema])
const updatedItemSchema = z.object({
  id: z.string(),
  workspace_id: z.union([z.string(), z.number()])
})
const invalid = { ok: false, code: 'invalid' } as const

const USER_FIELDS = new Set([
  'owner',
  'current_owner',
  'developer',
  'cc',
  'te',
  'de',
  'verifier',
  'fixer',
  'closer',
  'reporter',
  'participator',
  'auditer',
  'confirmer'
])
const FALLBACK_LABELS: Record<string, string> = {
  owner: '处理人',
  current_owner: '当前处理人',
  developer: '开发人员',
  cc: '抄送人',
  te: '测试人员',
  de: '开发人员',
  resolution: '解决方法',
  due: '预计结束',
  begin: '预计开始',
  deadline: '截止日期',
  priority: '优先级',
  severity: '严重程度',
  module: '模块',
  effort: '预估工时',
  remain: '剩余工时',
  comment: '流转评论',
  description: '流转评论'
}
const COMMENT_ENTRY_TYPES = { story: 'stories', bug: 'bug_remark', task: 'tasks' } as const

const membersCache = new Map<string, TapdStatusMember[]>()
const fieldsInfoCache = new Map<string, Record<string, FieldMeta>>()
const MAX_CACHE = 200

type FieldMeta = {
  name: string
  label: string
  htmlType: string
  options: TapdStatusFieldOption[]
}

export function clearTapdStatusCache(): void {
  membersCache.clear()
  fieldsInfoCache.clear()
}

function escapeHtmlText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function paragraphHtml(text: string): string {
  return `<p>${escapeHtmlText(text).replace(/\r\n?|\n/g, '<br>')}</p>`
}

function currentStatus(item: ExternalTask, labels: Record<string, string>): string {
  if (Object.hasOwn(labels, item.status)) {
    return item.status
  }
  return Object.entries(labels).find(([, label]) => label === item.status)?.[0] ?? item.status
}

function parseFieldOptions(raw: unknown): TapdStatusFieldOption[] {
  if (!raw || Array.isArray(raw)) {
    return []
  }
  if (typeof raw !== 'object') {
    return []
  }
  const options: TapdStatusFieldOption[] = []
  for (const [value, label] of Object.entries(raw as Record<string, unknown>)) {
    if (!value) continue
    if (typeof label === 'string' && label.trim()) {
      options.push({ value, label: label.trim() })
    } else if (typeof label === 'number') {
      options.push({ value, label: String(label) })
    }
  }
  return options
}

async function getFieldsInfo(
  ref: TapdTaskRef,
  token: string
): Promise<Record<string, FieldMeta>> {
  const cacheKey = `${ref.connectionId}:${ref.projectId}:${ref.kind}`
  const cached = fieldsInfoCache.get(cacheKey)
  if (cached) {
    return cached
  }
  const route = `${tapdTaskResource[ref.kind].route}/get_fields_info`
  const result = await tapdGet(route, new URLSearchParams({ workspace_id: ref.projectId }), token)
  if (!result.ok || !result.value || typeof result.value !== 'object' || Array.isArray(result.value)) {
    return {}
  }
  const parsed: Record<string, FieldMeta> = {}
  for (const [key, raw] of Object.entries(result.value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const entry = raw as Record<string, unknown>
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : key
    const label =
      typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : name
    const htmlType = typeof entry.html_type === 'string' ? entry.html_type.trim().toLowerCase() : ''
    const options = parseFieldOptions(entry.options)
    parsed[key] = { name, label, htmlType, options }
    parsed[name] = parsed[key]
  }
  if (fieldsInfoCache.size >= MAX_CACHE) {
    const oldest = fieldsInfoCache.keys().next().value
    if (oldest) fieldsInfoCache.delete(oldest)
  }
  fieldsInfoCache.set(cacheKey, parsed)
  return parsed
}

function extractMembers(raw: unknown): TapdStatusMember[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const byNick = new Map<string, TapdStatusMember>()
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    const record =
      'UserWorkspace' in row &&
      row.UserWorkspace &&
      typeof row.UserWorkspace === 'object' &&
      !Array.isArray(row.UserWorkspace)
        ? (row.UserWorkspace as Record<string, unknown>)
        : (row as Record<string, unknown>)
    const nick = typeof record.user === 'string' ? record.user.trim() : ''
    if (!nick || nick.length > 200) continue
    const name = typeof record.name === 'string' ? record.name.trim().slice(0, 200) : ''
    if (!byNick.has(nick) || (name && !byNick.get(nick)?.name)) {
      byNick.set(nick, { nick, name })
    }
  }
  return [...byNick.values()].sort((a, b) =>
    (a.name || a.nick).localeCompare(b.name || b.nick)
  )
}

async function getProjectMembers(
  ref: TapdTaskRef,
  token: string
): Promise<TapdStatusMember[]> {
  const cacheKey = `${ref.connectionId}:${ref.projectId}`
  const cached = membersCache.get(cacheKey)
  if (cached) {
    return cached
  }
  const primary = await tapdGet(
    'workspaces/users',
    new URLSearchParams({ workspace_id: ref.projectId, fields: 'user,name' }),
    token
  )
  let members = primary.ok ? extractMembers(primary.value) : []
  if (!members.length) {
    const fallback = await tapdGet(
      'workspaces/users',
      new URLSearchParams({ workspace_id: ref.projectId }),
      token
    )
    if (fallback.ok) {
      members = extractMembers(fallback.value)
    }
  }
  if (members.length) {
    if (membersCache.size >= MAX_CACHE) {
      const oldest = membersCache.keys().next().value
      if (oldest) membersCache.delete(oldest)
    }
    membersCache.set(cacheKey, members)
  }
  return members
}

async function fetchCurrentFieldValues(
  ref: TapdTaskRef,
  fieldNames: string[],
  token: string
): Promise<Record<string, string>> {
  if (!fieldNames.length) {
    return {}
  }
  const { route, wrapper } = tapdTaskResource[ref.kind]
  const unique = [...new Set(['id', ...fieldNames])]
  const result = await tapdGet(
    route,
    new URLSearchParams({
      workspace_id: ref.projectId,
      id: ref.id,
      fields: unique.join(','),
      limit: '1'
    }),
    token
  )
  if (!result.ok || !Array.isArray(result.value) || !result.value.length) {
    return {}
  }
  const first = result.value[0] as Record<string, unknown>
  const record = first?.[wrapper]
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return {}
  }
  const values: Record<string, string> = {}
  for (const name of fieldNames) {
    const raw = (record as Record<string, unknown>)[name]
    if (typeof raw === 'string' && raw.trim()) {
      values[name] = raw.trim()
    } else if (typeof raw === 'number') {
      values[name] = String(raw)
    }
  }
  return values
}

function resolveInputKind(
  fieldName: string,
  meta: FieldMeta | undefined,
  isComment: boolean
): TapdStatusFieldInputKind {
  if (isComment) return 'textarea'
  const htmlType = meta?.htmlType ?? ''
  if (htmlType.includes('user') || USER_FIELDS.has(fieldName.toLowerCase())) return 'user'
  if (htmlType === 'datetime') return 'datetime'
  if (htmlType === 'dateinput' || htmlType === 'date') return 'date'
  if (htmlType === 'multi_select' || htmlType === 'checkbox') {
    return meta?.options.length ? 'multi-select' : 'text'
  }
  if (htmlType === 'select' || htmlType === 'radio' || meta?.options.length) {
    return meta?.options.length ? 'select' : 'text'
  }
  if (htmlType === 'rich_edit' || htmlType === 'textarea') return 'textarea'
  if (htmlType === 'float' || htmlType === 'integer' || htmlType === 'number') return 'number'
  return 'text'
}

type PendingAppendField = {
  name: string
  required: boolean
  isComment: boolean
  sort: number
}

function normalizeAppendFields(
  rawFields: z.infer<typeof appendFieldSchema>[] | null | undefined
): PendingAppendField[] {
  if (!rawFields?.length) return []
  const byKey = new Map<string, PendingAppendField>()
  for (const raw of rawFields) {
    const dbModel = raw.DBModel?.trim().toLowerCase() ?? ''
    const isComment = dbModel === 'comment' || raw.FieldName === 'comment'
    const name = isComment ? 'comment' : raw.FieldName?.trim() ?? ''
    if (!name || name === 'status') continue
    const required = raw.Notnull === 'yes'
    const sortNum = Number(raw.Sort)
    const sort = Number.isFinite(sortNum) ? sortNum : 999
    const existing = byKey.get(name)
    if (existing) {
      existing.required = existing.required || required
      existing.sort = Math.min(existing.sort, sort)
    } else {
      byKey.set(name, { name, required, isComment, sort })
    }
  }
  return [...byKey.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
}

async function loadStatusMenu(
  ref: TapdTaskRef,
  item: ExternalTask,
  token: string,
  includeExtras: boolean
): Promise<ExternalTaskResult<TapdStatusMenuData>> {
  const params = new URLSearchParams({ workspace_id: ref.projectId })
  if (ref.kind === 'task') {
    const result = await tapdGet('tasks/get_fields_info', params, token)
    if (!result.ok) {
      return result
    }
    const fields = taskStatusSchema.safeParse(result.value)
    if (!fields.success) {
      return invalid
    }
    const labels = fields.data.status.options
    const current = currentStatus(item, labels)
    return {
      ok: true,
      value: {
        current,
        currentLabel: labels[current] || item.statusLabel || current,
        options: Object.entries(labels).flatMap(([id, label]) =>
          id === current ? [] : [{ id, label, fields: [] }]
        ),
        members: []
      }
    }
  }
  params.set('system', ref.kind)
  if (ref.kind === 'story') {
    if (!item.workItemTypeId) {
      return invalid
    }
    params.set('workitem_type_id', item.workItemTypeId)
  }
  const [statusMap, transitions] = await Promise.all([
    tapdGet('workflows/status_map', params, token),
    tapdGet('workflows/all_transitions', params, token)
  ])
  if (!statusMap.ok) {
    return statusMap
  }
  if (!transitions.ok) {
    return transitions
  }
  const labels = labelsSchema.safeParse(statusMap.value)
  const rules = transitionsSchema.safeParse(transitions.value)
  if (!labels.success || !rules.success) {
    return invalid
  }
  const current = currentStatus(item, labels.data)
  const transitionFields = new Map<string, PendingAppendField[]>()
  for (const rule of Array.isArray(rules.data) ? rules.data : [rules.data]) {
    if (
      rule.StepPrevious !== current ||
      rule.StepNext === current ||
      !Object.hasOwn(labels.data, rule.StepNext)
    ) {
      continue
    }
    const normalized = normalizeAppendFields(rule.Appendfield)
    const existing = transitionFields.get(rule.StepNext)
    if (!existing) {
      transitionFields.set(rule.StepNext, normalized)
    } else {
      const merged = new Map(existing.map((field) => [field.name, field]))
      for (const field of normalized) {
        const prev = merged.get(field.name)
        if (prev) {
          prev.required = prev.required || field.required
          prev.sort = Math.min(prev.sort, field.sort)
        } else {
          merged.set(field.name, field)
        }
      }
      transitionFields.set(
        rule.StepNext,
        [...merged.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
      )
    }
  }

  const allNonCommentNames = [
    ...new Set(
      [...transitionFields.values()]
        .flat()
        .filter((field) => !field.isComment)
        .map((field) => field.name)
    )
  ]
  const [fieldsInfo, currentValues] =
    includeExtras && allNonCommentNames.length
      ? await Promise.all([
          getFieldsInfo(ref, token),
          fetchCurrentFieldValues(ref, allNonCommentNames, token)
        ])
      : [{}, {}]

  let needsMembers = false
  const fieldMembers = new Map<string, TapdStatusMember>()
  const options = Array.from(transitionFields, ([id, pendingFields]) => ({
    id,
    label: labels.data[id],
    fields: pendingFields.map((field): TapdStatusField => {
      const meta = field.isComment
        ? undefined
        : fieldsInfo[field.name] ?? fieldsInfo[field.name.toLowerCase()]
      const inputKind = resolveInputKind(field.name, meta, field.isComment)
      if (inputKind === 'user') {
        needsMembers = true
        for (const opt of meta?.options ?? []) {
          if (!fieldMembers.has(opt.value)) {
            fieldMembers.set(opt.value, { nick: opt.value, name: opt.label === opt.value ? '' : opt.label })
          }
        }
      }
      const defaultValue = field.isComment ? undefined : currentValues[field.name]
      return {
        name: field.name,
        label: field.isComment
          ? '流转评论'
          : meta?.label || FALLBACK_LABELS[field.name.toLowerCase()] || field.name,
        required: field.required,
        inputKind,
        ...(field.isComment ? { isComment: true } : {}),
        ...(inputKind !== 'user' && meta?.options.length ? { options: meta.options } : {}),
        ...(defaultValue ? { defaultValue } : {})
      }
    })
  }))

  let members: TapdStatusMember[] = []
  if (includeExtras && needsMembers) {
    const projectMembers = await getProjectMembers(ref, token)
    const merged = new Map<string, TapdStatusMember>()
    for (const member of [...projectMembers, ...fieldMembers.values()]) {
      if (!merged.has(member.nick) || (member.name && !merged.get(member.nick)?.name)) {
        merged.set(member.nick, member)
      }
    }
    members = [...merged.values()].sort((a, b) =>
      (a.name || a.nick).localeCompare(b.name || b.nick)
    )
  }

  return {
    ok: true,
    value: {
      current,
      currentLabel: labels.data[current] || item.statusLabel || current,
      options,
      members
    }
  }
}

export async function listTapdStatusOptions(
  ref: TapdTaskRef,
  token: string
): Promise<ExternalTaskResult<TapdStatusMenuData>> {
  const current = await getTapdTask(ref, token)
  if (!current.ok) {
    return current
  }
  return current.value
    ? loadStatusMenu(ref, current.value, token, true)
    : { ok: false, code: 'not-found' }
}

export async function updateTapdStatus(
  ref: TapdTaskRef,
  expectedStatus: string,
  status: string,
  extraFields: Record<string, string> | undefined,
  comment: string | undefined,
  { author, token }: { author: string; token: string }
): Promise<ExternalTaskResult<ExternalTask>> {
  const current = await getTapdTask(ref, token)
  if (!current.ok) {
    return current
  }
  if (!current.value) {
    return { ok: false, code: 'not-found' }
  }
  const menu = await loadStatusMenu(ref, current.value, token, false)
  if (!menu.ok) {
    return menu
  }
  const option = menu.value.options.find(({ id }) => id === status)
  if (menu.value.current !== expectedStatus || !option) {
    return { ok: false, code: 'conflict' }
  }
  const allowedFields = new Map(
    option.fields.filter((field) => !field.isComment).map((field) => [field.name, field])
  )
  const commentField = option.fields.find((field) => field.isComment)
  const providedFields = extraFields ?? {}
  for (const key of Object.keys(providedFields)) {
    if (!allowedFields.has(key)) {
      return invalid
    }
  }
  const trimmedComment = comment?.trim() ?? ''
  if (commentField?.required && !trimmedComment) {
    return invalid
  }
  const postParams = new URLSearchParams({
    workspace_id: ref.projectId,
    id: ref.id,
    status: option.id,
    current_user: author
  })
  for (const [name, field] of allowedFields) {
    const value = (providedFields[name] ?? '').trim()
    if (field.required && !value) {
      return invalid
    }
    if (value) {
      postParams.set(name, value)
    }
  }
  const { route, wrapper } = tapdTaskResource[ref.kind]
  const result = await tapdPost(route, postParams, token)
  if (!result.ok) {
    return result
  }
  const parsed = z.object({ [wrapper]: updatedItemSchema }).safeParse(result.value)
  const updated = parsed.success ? parsed.data[wrapper] : undefined
  if (updated?.id !== ref.id || String(updated.workspace_id) !== ref.projectId) {
    return invalid
  }
  if (trimmedComment) {
    await tapdPost(
      'comments',
      new URLSearchParams({
        workspace_id: ref.projectId,
        entry_id: ref.id,
        entry_type: COMMENT_ENTRY_TYPES[ref.kind],
        author,
        description: paragraphHtml(trimmedComment)
      }),
      token
    )
  }
  const refreshed = await getTapdTask(ref, token)
  if (refreshed.ok && refreshed.value) {
    const item = refreshed.value
    if (!item.statusLabel && item.status === option.id) {
      item.statusLabel = option.label
    }
    return { ok: true, value: item }
  }
  return {
    ok: true,
    value: { ...current.value, status: option.id, statusLabel: option.label }
  }
}
