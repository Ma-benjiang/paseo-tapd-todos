import {
  openExternalUrl,
  useActionHandler,
  useActionScope,
  useRpc,
  type PluginHostProps,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Modal,
  ScrollView,
  Shortcut,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  boardItemRpc,
  commentsRpc,
  itemRpc,
  statusOptionsRpc,
  storyTasksRpc,
  type ExternalTask,
  type TapdProject,
  type TapdStatusMenuData,
  type TapdTaskComment,
  type TapdTaskKind,
  type TapdWorkItemKind,
} from "../shared/tapd-contracts";
import {
  dueDateState,
  formatObjectId,
  kindMeta,
  priorityTone,
  resolveKindLabel,
  shortModifiedLabel,
  statusText,
  tapdStoryWebUrl,
} from "../shared/tapd-helpers";
import { errorMessage, tapdKeys, unwrapTapdResult } from "./api";
import {
  fontSizes,
  hairline,
  hoverFill,
  isHovered,
  pressedFill,
  RADIUS,
} from "./design";
import { RichContent } from "./rich-content";
import { StatusTransitionModal } from "./status-picker";
import {
  ActionButton,
  EmptyState,
  ErrorBanner,
  InitialAvatar,
  SkeletonList,
  StatusPill,
  toneColor,
} from "./ui-parts";

type Theme = PluginHostProps["theme"];

export interface DetailTarget {
  id: string;
  project: TapdProject;
  kind: TapdWorkItemKind;
  typeLabel?: string;
  parentStory?: {
    id: string;
    target: DetailTarget;
  };
}

export function DetailView({
  theme,
  hostId,
  layout,
  target,
  currentAccountName,
  embedded = false,
  expanded = false,
  onToggleExpand,
  onBack,
  onOpenRelatedTask,
  onStatusChanged,
}: {
  theme: Theme;
  hostId: string;
  layout: PluginHostProps["layout"];
  target: DetailTarget;
  currentAccountName?: string;
  embedded?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  onBack: () => void;
  onOpenRelatedTask: (nextTarget: DetailTarget) => void;
  onStatusChanged: () => void;
}) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const queryClient = useQueryClient();
  const fetchItem = useRpc(itemRpc);
  const fetchBoardItem = useRpc(boardItemRpc);
  const fetchStatusOptions = useRpc(statusOptionsRpc);
  const fetchStoryTasks = useRpc(storyTasksRpc);
  const fetchComments = useRpc(commentsRpc);

  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [statusMenu, setStatusMenu] = useState<TapdStatusMenuData | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(true);
  const [commentsOpen, setCommentsOpen] = useState(true);
  const [collapsedComments, setCollapsedComments] = useState<Set<string>>(() => new Set());

  const [extraTasks, setExtraTasks] = useState<ExternalTask[]>([]);
  const [tasksPage, setTasksPage] = useState(1);
  const [tasksHasMore, setTasksHasMore] = useState<boolean | null>(null);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [extraComments, setExtraComments] = useState<TapdTaskComment[]>([]);
  const [commentsPage, setCommentsPage] = useState(1);
  const [commentsHasMore, setCommentsHasMore] = useState<boolean | null>(null);
  const [commentsError, setCommentsError] = useState<string | null>(null);

  const isBoard = target.kind === "board";
  const isStory = target.kind === "story" && target.typeLabel !== "TASK";
  const itemKey = tapdKeys.item(hostId, target.project.id, target.kind, target.id);
  const objectId = formatObjectId(target.kind, target.id);
  const kindLabel = resolveKindLabel(target.kind, target.typeLabel);
  const meta = kindMeta(target.kind);

  useEffect(() => {
    setStatusModalOpen(false);
    setStatusMenu(null);
    setMoreOpen(false);
    setCollapsedComments(new Set());
    setExtraTasks([]);
    setTasksPage(1);
    setTasksHasMore(null);
    setTasksError(null);
    setExtraComments([]);
    setCommentsPage(1);
    setCommentsHasMore(null);
    setCommentsError(null);
  }, [target.project.id, target.kind, target.id]);

  const detailQuery = useQuery({
    queryKey: itemKey,
    queryFn: async () => {
      if (isBoard) {
        return unwrapTapdResult(
          await fetchBoardItem({ projectId: target.project.id, id: target.id }),
        );
      }
      return unwrapTapdResult(
        await fetchItem({
          projectId: target.project.id,
          kind: target.kind as TapdTaskKind,
          id: target.id,
        }),
      );
    },
  });

  const task = detailQuery.data ?? null;

  const statusMenuMutation = useMutation({
    mutationFn: async () =>
      unwrapTapdResult(
        await fetchStatusOptions({
          projectId: target.project.id,
          kind: target.kind as TapdTaskKind,
          id: target.id,
        }),
      ),
    onSuccess: (menu) => {
      if (menu.options.length === 0) {
        toast.show("当前工单没有可用的状态流转", { variant: "info" });
        return;
      }
      setStatusMenu(menu);
      setStatusModalOpen(true);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });

  const storyTasksQuery = useQuery({
    queryKey: tapdKeys.storyTasks(hostId, target.project.id, target.id),
    enabled: isStory && Boolean(task),
    queryFn: async () =>
      unwrapTapdResult(
        await fetchStoryTasks({
          projectId: target.project.id,
          storyId: target.id,
          page: 1,
        }),
      ),
  });

  const loadMoreTasksMutation = useMutation({
    mutationFn: async () => {
      const nextPage = tasksPage + 1;
      return {
        nextPage,
        result: unwrapTapdResult(
          await fetchStoryTasks({
            projectId: target.project.id,
            storyId: target.id,
            page: nextPage,
          }),
        ),
      };
    },
    onSuccess: ({ nextPage, result }) => {
      setTasksPage(nextPage);
      setTasksHasMore(result.hasMore);
      setTasksError(null);
      setExtraTasks((prev) => [...prev, ...result.items]);
    },
    onError: (error) => setTasksError(errorMessage(error)),
  });

  const commentsQuery = useQuery({
    queryKey: tapdKeys.comments(
      hostId,
      target.project.id,
      target.kind as TapdTaskKind,
      target.id,
    ),
    enabled: !isBoard && Boolean(task),
    queryFn: async () =>
      unwrapTapdResult(
        await fetchComments({
          projectId: target.project.id,
          kind: target.kind as TapdTaskKind,
          id: target.id,
          page: 1,
        }),
      ),
  });

  const loadMoreCommentsMutation = useMutation({
    mutationFn: async () => {
      const nextPage = commentsPage + 1;
      return {
        nextPage,
        result: unwrapTapdResult(
          await fetchComments({
            projectId: target.project.id,
            kind: target.kind as TapdTaskKind,
            id: target.id,
            page: nextPage,
          }),
        ),
      };
    },
    onSuccess: ({ nextPage, result }) => {
      setCommentsPage(nextPage);
      setCommentsHasMore(result.hasMore);
      setCommentsError(null);
      setExtraComments((prev) => [...prev, ...result.items]);
    },
    onError: (error) => setCommentsError(errorMessage(error)),
  });

  const handleCopyObjectId = async () => {
    try {
      await copyText(objectId);
      toast.show(`已复制 ${objectId}`, { variant: "success" });
    } catch {
      toast.error("复制失败，请手动选中对象 ID。");
    }
  };

  const handleCopyUrl = async () => {
    if (!task) return;
    try {
      await copyText(task.url);
      toast.show("已复制 TAPD 链接", { variant: "success" });
    } catch {
      toast.error("无法复制链接。");
    }
  };

  const handleCopyMarkdown = async () => {
    if (!task) return;
    try {
      await copyText(`[${objectId} ${task.title}](${task.url})`);
      toast.show("已复制 Markdown 引用", { variant: "success" });
    } catch {
      toast.error("无法复制引用。");
    }
  };

  const handleOpenStatus = () => {
    if (isBoard || !task || statusMenuMutation.isPending) return;
    statusMenuMutation.mutate();
  };

  const handleRefreshDetail = () => {
    void detailQuery.refetch();
    if (isStory) void storyTasksQuery.refetch();
    if (!isBoard) void commentsQuery.refetch();
  };

  const handleStatusUpdated = async (updated: ExternalTask, hasComment: boolean) => {
    queryClient.setQueryData(itemKey, updated);
    onStatusChanged();
    if (hasComment && !isBoard) {
      setExtraComments([]);
      setCommentsPage(1);
      setCommentsHasMore(null);
      await queryClient.invalidateQueries({
        queryKey: tapdKeys.comments(
          hostId,
          target.project.id,
          target.kind as TapdTaskKind,
          target.id,
        ),
      });
    }
  };

  const detailScope = useActionScope("tapd-detail", {
    active: !statusModalOpen && !moreOpen,
  });
  useActionHandler(
    "detail.copy-id",
    () => {
      void handleCopyObjectId();
    },
    { scope: detailScope },
  );
  useActionHandler(
    "detail.status",
    () => {
      handleOpenStatus();
    },
    { scope: detailScope, enabled: !isBoard && Boolean(task) },
  );
  useActionHandler(
    "detail.back",
    () => {
      if (!embedded || target.parentStory) {
        onBack();
      }
    },
    { scope: detailScope },
  );

  // Deduplicate related tasks
  const mergedTasks: ExternalTask[] = [];
  const seenTaskIds = new Set<string>();
  for (const item of [...(storyTasksQuery.data?.items ?? []), ...extraTasks]) {
    if (!seenTaskIds.has(item.id)) {
      seenTaskIds.add(item.id);
      mergedTasks.push(item);
    }
  }
  const hasMoreTasks = tasksHasMore ?? storyTasksQuery.data?.hasMore ?? false;

  // Deduplicate comments
  const mergedComments: TapdTaskComment[] = [];
  const seenCommentIds = new Set<string>();
  for (const item of [...(commentsQuery.data?.items ?? []), ...extraComments]) {
    if (!seenCommentIds.has(item.id)) {
      seenCommentIds.add(item.id);
      mergedComments.push(item);
    }
  }
  const hasMoreComments = commentsHasMore ?? commentsQuery.data?.hasMore ?? false;

  const details = task?.details;
  const currentStatusLabel = task ? statusText(target.kind, task) : "";
  const dueState = details?.due ? dueDateState(details.due) : null;

  const toggleComment = (id: string) => {
    setCollapsedComments((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderPropCell = (
    label: string,
    content: React.ReactNode,
  ) => (
    <View
      key={label}
      style={{
        minWidth: layout.compact ? "45%" : 148,
        flexGrow: 1,
        flexBasis: layout.compact ? "45%" : 148,
        gap: 2.5,
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 0.5, fontWeight: "400" }}>
        {label}
      </Text>
      {content}
    </View>
  );

  const propText = (value: string, color?: string) => (
    <Text selectable style={{ color: color ?? theme.colors.foreground, fontSize: fs.sm, fontWeight: "400" }}>
      {value}
    </Text>
  );

  const propertyNodes: React.ReactNode[] = [];
  if (task) {
    propertyNodes.push(
      renderPropCell(
        "对象 ID",
        <Text
          selectable
          style={{
            color: theme.colors.foreground,
            fontSize: fs.code - 0.5,
            fontFamily: "monospace",
            fontWeight: "400",
          }}
        >
          {objectId}
        </Text>,
      ),
    );
    propertyNodes.push(renderPropCell("负责人", propText(task.assignee || "未分配")));
    if (task.creator) propertyNodes.push(renderPropCell("创建人", propText(task.creator)));
    if (details?.developer) propertyNodes.push(renderPropCell("开发人员", propText(details.developer)));
    if (details?.module) propertyNodes.push(renderPropCell("所属模块", propText(details.module)));
    if (details?.relatedStoryId) {
      const relatedId = details.relatedStoryId;
      const relatedName = details.relatedStoryName || `#${relatedId}`;
      const storyUrl = tapdStoryWebUrl(target.project.id, relatedId);
      propertyNodes.push(
        renderPropCell(
          target.kind === "story" ? "父需求" : "关联需求",
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                onOpenRelatedTask({
                  id: relatedId,
                  project: target.project,
                  kind: "story",
                  parentStory: { id: target.id, target },
                })
              }
              style={{ flexShrink: 1 }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.accent,
                  fontSize: fs.sm,
                  fontWeight: "400",
                  textDecorationLine: "underline",
                }}
              >
                {relatedName}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="在 TAPD 打开需求"
              hitSlop={4}
              onPress={() => void openExternalUrl(storyUrl)}
            >
              <Icon name="ExternalLink" size={11} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>,
        ),
      );
    }
    if (details?.releaseName || details?.releaseId) {
      propertyNodes.push(
        renderPropCell("发布计划", propText(details.releaseName || details.releaseId || "")),
      );
    }
    if (details?.iterationName || details?.iterationId) {
      propertyNodes.push(
        renderPropCell("迭代", propText(details.iterationName || details.iterationId || "")),
      );
    }
    if (details?.progress != null) {
      const pct = Math.max(0, Math.min(100, details.progress));
      propertyNodes.push(
        renderPropCell(
          "进度",
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 }}>
            <View
              style={{
                flex: 1,
                maxWidth: 90,
                height: 4,
                borderRadius: 2,
                backgroundColor: theme.colors.surface2,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${pct}%`,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: pct >= 100 ? theme.colors.statusSuccess : theme.colors.accent,
                }}
              />
            </View>
            <Text style={{ color: theme.colors.foreground, fontSize: fs.sm }}>
              {details.progress}%
            </Text>
          </View>,
        ),
      );
    }
    if (details?.begin) propertyNodes.push(renderPropCell("预计开始", propText(details.begin)));
    if (details?.due) {
      propertyNodes.push(
        renderPropCell(
          "预计结束",
          propText(
            dueState === "overdue" ? `逾期 · ${details.due}` : details.due,
            dueState === "overdue"
              ? theme.colors.statusDanger
              : dueState === "soon"
                ? theme.colors.statusWarning
                : undefined,
          ),
        ),
      );
    }
    if (details?.completed) propertyNodes.push(renderPropCell("完成时间", propText(details.completed)));
    if (details?.created) propertyNodes.push(renderPropCell("创建时间", propText(details.created)));
    if (task.modified) propertyNodes.push(renderPropCell("最近更新", propText(task.modified)));
    if (details?.effort != null) propertyNodes.push(renderPropCell("预估工时", propText(String(details.effort))));
    if (details?.completedEffort != null) {
      propertyNodes.push(renderPropCell("完成工时", propText(String(details.completedEffort))));
    }
    if (details?.remainingEffort != null) {
      propertyNodes.push(renderPropCell("剩余工时", propText(String(details.remainingEffort))));
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      {/* Slim 44px Top Bar matching paseo-gitea-browser */}
      <View
        style={{
          height: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: layout.compact ? 10 : 14,
          borderBottomWidth: 1,
          borderBottomColor: hairline(theme),
          backgroundColor: theme.colors.surface0,
        }}
      >
        {!embedded || target.parentStory ? (
          <ActionButton
            theme={theme}
            icon="ArrowLeft"
            variant="ghost"
            size="sm"
            accessibilityLabel={target.parentStory ? "返回上级" : "返回列表"}
            onPress={onBack}
          />
        ) : null}
        {onToggleExpand ? (
          <ActionButton
            theme={theme}
            icon={expanded ? "Minimize2" : "Maximize2"}
            variant="ghost"
            size="sm"
            accessibilityLabel={expanded ? "恢复分栏视图" : "展开详情"}
            onPress={onToggleExpand}
          />
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`复制 ${objectId}`}
          onPress={() => void handleCopyObjectId()}
          style={(state) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 7,
            paddingVertical: 4,
            borderRadius: RADIUS.pill,
            backgroundColor: state.pressed
              ? pressedFill(theme)
              : isHovered(state)
                ? hoverFill(theme)
                : "transparent",
            flexShrink: 1,
          })}
        >
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: fs.sm - 0.5,
              fontFamily: "monospace",
              fontWeight: "400",
            }}
          >
            {target.project.name} / {objectId}
          </Text>
        </Pressable>

        {task ? (
          <ActionButton
            theme={theme}
            icon="ExternalLink"
            variant="ghost"
            size="sm"
            accessibilityLabel="在 TAPD 打开"
            onPress={() => void openExternalUrl(task.url)}
          />
        ) : null}

        <View style={{ flex: 1, minWidth: 6 }} />

        {task && !isBoard && currentStatusLabel ? (
          <ActionButton
            theme={theme}
            label={currentStatusLabel}
            afterIcon="ChevronDown"
            variant="tinted"
            size="sm"
            loading={statusMenuMutation.isPending}
            accessibilityLabel="流转状态"
            onPress={handleOpenStatus}
            style={layout.compact ? { maxWidth: 120 } : undefined}
          />
        ) : null}

        <ActionButton
          theme={theme}
          icon="RefreshCw"
          variant="ghost"
          size="sm"
          accessibilityLabel="刷新详情"
          loading={detailQuery.isFetching && !detailQuery.isLoading}
          onPress={handleRefreshDetail}
        />

        {task ? (
          <ActionButton
            theme={theme}
            icon="Ellipsis"
            variant="ghost"
            size="sm"
            accessibilityLabel="更多操作"
            onPress={() => setMoreOpen(true)}
          />
        ) : null}
      </View>

      {/* Centered 720px Paseo Reading Column */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.compact ? 14 : 24,
          paddingVertical: layout.compact ? 16 : 22,
          alignItems: "center",
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: "100%", maxWidth: 720, gap: 16 }}>
          {detailQuery.isLoading && !task ? (
            <SkeletonList theme={theme} rows={5} />
          ) : detailQuery.isError && !task ? (
            <ErrorBanner
              theme={theme}
              message={errorMessage(detailQuery.error)}
              onRetry={() => void detailQuery.refetch()}
            />
          ) : !task ? (
            <EmptyState
              theme={theme}
              icon="Inbox"
              title="工单不存在或已被移动"
              description="请返回待办列表刷新后重试。"
            />
          ) : (
            <>
              {/* Quiet Hero */}
              <View style={{ gap: 10 }}>
                <Text
                  selectable
                  style={{
                    color: theme.colors.foreground,
                    fontSize: fs.lg + 2,
                    fontWeight: "500",
                    lineHeight: (fs.lg + 2) * 1.38,
                  }}
                >
                  {task.title}
                </Text>

                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name={meta.icon} size={13} color={toneColor(theme, meta.tone)} />
                    <Text
                      style={{
                        color: toneColor(theme, meta.tone),
                        fontSize: fs.sm,
                        fontWeight: "400",
                      }}
                    >
                      {kindLabel}
                    </Text>
                  </View>

                  {currentStatusLabel ? (
                    <StatusPill
                      theme={theme}
                      label={currentStatusLabel}
                      tone="default"
                      afterIcon={!isBoard ? "ChevronDown" : undefined}
                      onPress={!isBoard ? handleOpenStatus : undefined}
                      accessibilityLabel="点击修改状态"
                    />
                  ) : null}

                  {task.priority ? (
                    <StatusPill
                      theme={theme}
                      label={task.priority}
                      tone={priorityTone(task.priority)}
                    />
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`复制对象 ID ${objectId}`}
                    onPress={() => void handleCopyObjectId()}
                    style={(state) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 7,
                      paddingVertical: 2.5,
                      borderRadius: RADIUS.pill,
                      backgroundColor: state.pressed
                        ? pressedFill(theme)
                        : isHovered(state)
                          ? theme.colors.surface2
                          : theme.colors.surface1,
                    })}
                  >
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: fs.code - 1,
                        fontFamily: "monospace",
                      }}
                    >
                      {objectId}
                    </Text>
                    <Icon name="Copy" size={11} color={theme.colors.foregroundMuted} />
                    {!layout.compact && typeof Shortcut === "function" ? (
                      <Shortcut action="detail.copy-id" />
                    ) : null}
                  </Pressable>

                  {task.modified ? (
                    <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 0.5 }}>
                      {shortModifiedLabel(task.modified)}
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* Borderless Key-Value Properties Strip ABOVE Description */}
              <View
                style={{
                  borderTopWidth: 1,
                  borderBottomWidth: 1,
                  borderColor: hairline(theme),
                  paddingVertical: 12,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10, columnGap: 14 }}>
                  {propertyNodes}
                </View>
                {task.labels?.length ? (
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 5,
                      paddingTop: 2,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: fs.sm - 0.5,
                        marginRight: 2,
                      }}
                    >
                      标签
                    </Text>
                    {task.labels.map((label) => (
                      <StatusPill key={label} theme={theme} label={label} tone="muted" />
                    ))}
                  </View>
                ) : null}
              </View>

              {/* Description */}
              <View style={{ gap: 6, paddingVertical: 2 }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: fs.sm,
                    fontWeight: "500",
                  }}
                >
                  描述
                </Text>
                <RichContent
                  theme={theme}
                  hostId={hostId}
                  projectId={target.project.id}
                  html={task.description}
                  baseUrl={task.url}
                  emptyText="暂无描述。"
                />
              </View>

              {/* Collapsible Related Tasks Card (stories only) */}
              {isStory ? (
                <View
                  style={{
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: hairline(theme),
                    backgroundColor: theme.colors.surface1,
                    overflow: "hidden",
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: tasksOpen }}
                    onPress={() => setTasksOpen((open) => !open)}
                    style={(state) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      backgroundColor: state.pressed
                        ? pressedFill(theme)
                        : isHovered(state)
                          ? hoverFill(theme)
                          : "transparent",
                    })}
                  >
                    <Icon name="CheckSquare" size={15} color={theme.colors.statusSuccess} />
                    <Text
                      style={{
                        flex: 1,
                        color: theme.colors.foreground,
                        fontSize: fs.base,
                        fontWeight: "500",
                      }}
                    >
                      关联任务
                      {!storyTasksQuery.isLoading && !storyTasksQuery.isError
                        ? ` (${mergedTasks.length}${hasMoreTasks ? "+" : ""})`
                        : ""}
                    </Text>
                    <Icon
                      name={tasksOpen ? "ChevronDown" : "ChevronRight"}
                      size={14}
                      color={theme.colors.foregroundMuted}
                    />
                  </Pressable>

                  {tasksOpen ? (
                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: hairline(theme),
                        padding: 6,
                        gap: 2,
                      }}
                    >
                      {storyTasksQuery.isLoading ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 8,
                            padding: 10,
                          }}
                        >
                          <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
                          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                            正在加载关联任务…
                          </Text>
                        </View>
                      ) : storyTasksQuery.isError ? (
                        <View style={{ padding: 6 }}>
                          <ErrorBanner
                            theme={theme}
                            message="无法加载关联任务。"
                            onRetry={() => void storyTasksQuery.refetch()}
                          />
                        </View>
                      ) : mergedTasks.length === 0 ? (
                        <Text
                          style={{
                            color: theme.colors.foregroundMuted,
                            fontSize: fs.sm,
                            paddingHorizontal: 10,
                            paddingVertical: 10,
                          }}
                        >
                          暂无关联任务
                        </Text>
                      ) : (
                        mergedTasks.map((related) => {
                          const relatedStatus = statusText("task", related);
                          return (
                            <Pressable
                              key={related.id}
                              accessibilityRole="button"
                              onPress={() =>
                                onOpenRelatedTask({
                                  id: related.id,
                                  project: target.project,
                                  kind: "task",
                                  parentStory: { id: target.id, target },
                                })
                              }
                              style={(state) => ({
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 8,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                borderRadius: RADIUS.sm,
                                backgroundColor: state.pressed
                                  ? pressedFill(theme)
                                  : isHovered(state)
                                    ? hoverFill(theme)
                                    : "transparent",
                              })}
                            >
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    color: theme.colors.foreground,
                                    fontSize: fs.base - 0.5,
                                    fontWeight: "400",
                                  }}
                                >
                                  {related.title}
                                </Text>
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    color: theme.colors.foregroundMuted,
                                    fontSize: fs.sm - 1,
                                  }}
                                >
                                  {[
                                    formatObjectId("task", related.id),
                                    related.assignee || "未分配",
                                    shortModifiedLabel(related.modified),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </Text>
                              </View>
                              {relatedStatus ? (
                                <StatusPill theme={theme} label={relatedStatus} tone="muted" />
                              ) : null}
                            </Pressable>
                          );
                        })
                      )}

                      {tasksError ? (
                        <View style={{ padding: 6 }}>
                          <ErrorBanner
                            theme={theme}
                            message={tasksError}
                            onRetry={() => loadMoreTasksMutation.mutate()}
                          />
                        </View>
                      ) : null}

                      {hasMoreTasks ? (
                        <View style={{ alignItems: "center", paddingVertical: 6 }}>
                          <ActionButton
                            theme={theme}
                            label="加载更多任务"
                            variant="ghost"
                            size="sm"
                            loading={loadMoreTasksMutation.isPending}
                            onPress={() => loadMoreTasksMutation.mutate()}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Collapsible Comments Section (read-only) */}
              {!isBoard ? (
                <View style={{ gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: commentsOpen }}
                    onPress={() => setCommentsOpen((open) => !open)}
                    style={(state) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      paddingVertical: 4,
                      paddingHorizontal: 2,
                      borderRadius: 6,
                      backgroundColor: isHovered(state) ? hoverFill(theme) : "transparent",
                    })}
                  >
                    <Icon
                      name={commentsOpen ? "ChevronDown" : "ChevronRight"}
                      size={14}
                      color={theme.colors.foregroundMuted}
                    />
                    <Text
                      style={{
                        color: theme.colors.foregroundMuted,
                        fontSize: fs.sm,
                        fontWeight: "500",
                      }}
                    >
                      评论
                      {!commentsQuery.isLoading && !commentsQuery.isError
                        ? ` (${mergedComments.length}${hasMoreComments ? "+" : ""})`
                        : ""}
                    </Text>
                  </Pressable>

                  {commentsOpen ? (
                    commentsQuery.isLoading ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                          正在加载评论…
                        </Text>
                      </View>
                    ) : commentsQuery.isError ? (
                      <ErrorBanner
                        theme={theme}
                        message="无法加载评论。"
                        onRetry={() => void commentsQuery.refetch()}
                      />
                    ) : mergedComments.length === 0 ? (
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                        暂无评论
                      </Text>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {mergedComments.map((comment) => {
                          const collapsed = collapsedComments.has(comment.id);
                          return (
                            <View
                              key={comment.id}
                              style={{
                                borderRadius: RADIUS.lg,
                                borderWidth: 1,
                                borderColor: hairline(theme),
                                backgroundColor: theme.colors.surface1,
                                overflow: "hidden",
                              }}
                            >
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => toggleComment(comment.id)}
                                style={(state) => ({
                                  minHeight: 36,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 7,
                                  paddingHorizontal: 12,
                                  paddingVertical: 7,
                                  backgroundColor: state.pressed
                                    ? pressedFill(theme)
                                    : isHovered(state)
                                      ? hoverFill(theme)
                                      : "transparent",
                                })}
                              >
                                <InitialAvatar theme={theme} name={comment.author} size={20} />
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    color: theme.colors.foreground,
                                    fontSize: fs.sm,
                                    fontWeight: "400",
                                  }}
                                >
                                  {comment.author}
                                </Text>
                                <View style={{ flex: 1 }} />
                                <Text
                                  style={{
                                    color: theme.colors.foregroundMuted,
                                    fontSize: fs.sm - 0.5,
                                  }}
                                >
                                  {shortModifiedLabel(comment.created) || comment.created}
                                </Text>
                                {collapsed ? (
                                  <Icon
                                    name="ChevronRight"
                                    size={13}
                                    color={theme.colors.foregroundMuted}
                                  />
                                ) : null}
                              </Pressable>
                              {!collapsed ? (
                                <View style={{ paddingHorizontal: 14, paddingTop: 2, paddingBottom: 12 }}>
                                  <RichContent
                                    theme={theme}
                                    hostId={hostId}
                                    projectId={target.project.id}
                                    html={comment.body}
                                    baseUrl={task.url}
                                    emptyText="暂无评论内容。"
                                  />
                                </View>
                              ) : null}
                            </View>
                          );
                        })}

                        {commentsError ? (
                          <ErrorBanner
                            theme={theme}
                            message={commentsError}
                            onRetry={() => loadMoreCommentsMutation.mutate()}
                          />
                        ) : null}

                        {hasMoreComments ? (
                          <View style={{ alignItems: "center" }}>
                            <ActionButton
                              theme={theme}
                              label="加载更多评论"
                              variant="outline"
                              size="sm"
                              loading={loadMoreCommentsMutation.isPending}
                              onPress={() => loadMoreCommentsMutation.mutate()}
                            />
                          </View>
                        ) : null}
                      </View>
                    )
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {/* Status Transition Modal */}
      {!isBoard ? (
        <StatusTransitionModal
          theme={theme}
          open={statusModalOpen}
          onOpenChange={setStatusModalOpen}
          projectId={target.project.id}
          kind={target.kind as TapdTaskKind}
          id={target.id}
          menu={statusMenu}
          currentAccountName={currentAccountName}
          onUpdated={(updated, hasComment) => void handleStatusUpdated(updated, hasComment)}
        />
      ) : null}

      {/* More Actions Modal */}
      <Modal title="更多操作" open={moreOpen} onOpenChange={setMoreOpen}>
        <Modal.Content
          style={{ backgroundColor: theme.colors.surface1 }}
          contentContainerStyle={{ padding: 10, gap: 2 }}
        >
          {(
            [
              {
                label: "复制对象 ID",
                hint: objectId,
                icon: "Copy",
                onPress: () => {
                  setMoreOpen(false);
                  void handleCopyObjectId();
                },
              },
              {
                label: "复制 TAPD 链接",
                icon: "Link",
                onPress: () => {
                  setMoreOpen(false);
                  void handleCopyUrl();
                },
              },
              {
                label: "复制 Markdown 引用",
                icon: "FileText",
                onPress: () => {
                  setMoreOpen(false);
                  void handleCopyMarkdown();
                },
              },
              {
                label: "在浏览器打开",
                icon: "ExternalLink",
                onPress: () => {
                  setMoreOpen(false);
                  if (task) void openExternalUrl(task.url);
                },
              },
            ] as const
          ).map((entry) => (
            <Pressable
              key={entry.label}
              accessibilityRole="button"
              onPress={entry.onPress}
              style={(state) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: RADIUS.sm,
                backgroundColor: state.pressed
                  ? pressedFill(theme)
                  : isHovered(state)
                    ? hoverFill(theme)
                    : "transparent",
              })}
            >
              <Icon name={entry.icon} size={15} color={theme.colors.foregroundMuted} />
              <Text
                style={{
                  flex: 1,
                  color: theme.colors.foreground,
                  fontSize: fs.base,
                  fontWeight: "400",
                }}
              >
                {entry.label}
              </Text>
              {"hint" in entry && entry.hint ? (
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: fs.code - 1,
                    fontFamily: "monospace",
                  }}
                >
                  {entry.hint}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </Modal.Content>
      </Modal>
    </View>
  );
}
