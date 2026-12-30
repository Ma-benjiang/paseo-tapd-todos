import {
  useActionHandler,
  useActionScope,
  useRpc,
  useSettings,
  type PluginHostProps,
  type PluginScreenParams,
} from "@getpaseo/plugin/client";
import {
  copyText,
  FlatList,
  Icon,
  ScrollView,
  Shortcut,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type FlatList as NativeFlatList,
  type LayoutChangeEvent,
  type TextInput as NativeTextInput,
} from "react-native";
import {
  connectionRpc,
  projectsRpc,
  resolveObjectRpc,
  tapdTaskIdSchema,
  tapdViewSettings,
  tapdWorkItemKindSchema,
  todoListRpc,
  type TapdProject,
  type TapdTodoItem,
} from "../shared/tapd-contracts";
import {
  dueDateState,
  formatObjectId,
  formatRelativeTime,
  kindMeta,
  priorityTone,
  shortModifiedLabel,
  statusText,
  TYPE_LABELS,
} from "../shared/tapd-helpers";
import {
  errorMessage,
  tapdKeys,
  TapdRpcError,
  unwrapTapdResult,
  type TodoFilterKey,
} from "./api";
import { AccountModal, ConnectionPanel } from "./connection-view";
import {
  fontSizes,
  hairline,
  hoverFill,
  isHovered,
  pressedFill,
  RADIUS,
} from "./design";
import { DetailView, type DetailTarget } from "./detail-view";
import { FilterModal } from "./filter-modal";
import {
  ActionButton,
  EmptyState,
  ErrorBanner,
  InitialAvatar,
  SearchablePickerModal,
  SkeletonList,
  toneColor,
  WarningBanner,
} from "./ui-parts";

const CATEGORY_TABS = [
  ["", "全部"],
  ["STORY", "需求"],
  ["BUG", "缺陷"],
  ["TASK", "任务"],
  ["ITEM", "看板"],
] as const;

function TodoFeedItem({
  theme,
  item,
  showProject,
  selected,
  isNarrow,
  onOpen,
  onCopyId,
}: {
  theme: PluginHostProps["theme"];
  item: TapdTodoItem;
  showProject: boolean;
  selected: boolean;
  isNarrow: boolean;
  onOpen: () => void;
  onCopyId: (objectId: string) => void;
}) {
  const fs = fontSizes(theme);
  const meta = kindMeta(item.kind);
  const objectId = formatObjectId(item.kind, item.id);
  const currentStatus = statusText(item.kind, item);
  const dueState = item.due ? dueDateState(item.due) : null;
  const pTone = priorityTone(item.priority);

  const rightLabel =
    dueState === "overdue"
      ? `逾期 ${item.due.slice(5)}`
      : dueState === "soon"
        ? item.due.slice(5)
        : shortModifiedLabel(item.modified);
  const rightColor =
    dueState === "overdue"
      ? theme.colors.statusDanger
      : dueState === "soon"
        ? theme.colors.statusWarning
        : theme.colors.foregroundMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onOpen}
      style={(state) => ({
        paddingHorizontal: 10,
        paddingVertical: 9,
        borderRadius: RADIUS.sm,
        backgroundColor: selected
          ? theme.colors.surface2
          : state.pressed
            ? pressedFill(theme)
            : isHovered(state)
              ? hoverFill(theme)
              : "transparent",
        gap: 4,
      })}
    >
      {(state) => {
        const hovered = isHovered(state);
        return (
          <>
            {/* Line 1: kind icon · title · right-aligned due/updated */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <Icon name={meta.icon} size={14} color={toneColor(theme, meta.tone)} />
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  color: theme.colors.foreground,
                  fontSize: fs.base - 0.5,
                  fontWeight: selected ? "500" : "400",
                }}
              >
                {item.title}
              </Text>
              {rightLabel ? (
                <Text
                  numberOfLines={1}
                  style={{
                    color: rightColor,
                    fontSize: fs.sm - 1,
                    fontWeight: dueState === "overdue" ? "500" : "400",
                  }}
                >
                  {rightLabel}
                </Text>
              ) : null}
            </View>

            {/* Line 2: TAPD-R... · project · status · priority | hover copy */}
            <View
              style={{
                paddingLeft: 21,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                minHeight: 19,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: fs.sm - 1,
                  fontFamily: "monospace",
                }}
              >
                {objectId}
              </Text>
              {showProject ? (
                <>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
                    ·
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: fs.sm - 1,
                      flexShrink: 1,
                    }}
                  >
                    {item.project.name}
                  </Text>
                </>
              ) : null}
              {currentStatus ? (
                <>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
                    ·
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: fs.sm - 1,
                      flexShrink: 1,
                    }}
                  >
                    {currentStatus}
                  </Text>
                </>
              ) : null}
              {item.priority ? (
                <>
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
                    ·
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: pTone === "muted" ? theme.colors.foregroundMuted : toneColor(theme, pTone),
                      fontSize: fs.sm - 1,
                    }}
                  >
                    {item.priority}
                  </Text>
                </>
              ) : null}

              <View style={{ flex: 1, minWidth: 4 }} />

              {hovered || isNarrow ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`复制 ${objectId}`}
                  hitSlop={4}
                  onPress={(event) => {
                    event.stopPropagation();
                    onCopyId(objectId);
                  }}
                  style={(btnState) => ({
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: btnState.pressed
                      ? pressedFill(theme)
                      : isHovered(btnState)
                        ? theme.colors.surface1
                        : "transparent",
                  })}
                >
                  <Icon name="Copy" size={12} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
            </View>
          </>
        );
      }}
    </Pressable>
  );
}

export function TapdApp({
  theme,
  host,
  layout,
  params,
  isWorkspacePanel = false,
  initialProjectFilter,
  initialTypeFilter,
  initialSelectedTarget,
  onPanelStateChange,
}: {
  theme: PluginHostProps["theme"];
  host: PluginHostProps["host"];
  layout: PluginHostProps["layout"];
  params?: PluginScreenParams;
  isWorkspacePanel?: boolean;
  initialProjectFilter?: string;
  initialTypeFilter?: string;
  initialSelectedTarget?: DetailTarget | null;
  onPanelStateChange?: (state: {
    projectId: string | null;
    typeFilter: string;
    selected: DetailTarget | null;
  }) => void;
}) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const queryClient = useQueryClient();
  const fetchConnection = useRpc(connectionRpc);
  const fetchProjects = useRpc(projectsRpc);
  const fetchTodos = useRpc(todoListRpc);
  const resolveObject = useRpc(resolveObjectRpc);
  const viewSettings = useSettings(tapdViewSettings);

  const searchRef = useRef<NativeTextInput>(null);
  const listRef = useRef<NativeFlatList<TapdTodoItem>>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appliedParamKeyRef = useRef("");

  const [containerWidth, setContainerWidth] = useState(0);
  const [selectedTarget, setSelectedTarget] = useState<DetailTarget | null>(
    initialSelectedTarget ?? null,
  );
  const [detailExpanded, setDetailExpanded] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  const [projectFilter, setProjectFilter] = useState(initialProjectFilter ?? "");
  const [typeFilter, setTypeFilter] = useState(initialTypeFilter ?? "");
  const [timeFilter, setTimeFilter] = useState<"all" | "current-year">("all");
  const [order, setOrder] = useState<"due" | "updated">("due");
  const [searchDraft, setSearchDraft] = useState(params?.q ?? "");
  const [searchQuery, setSearchQuery] = useState((params?.q ?? "").trim());

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [resolvingObjectId, setResolvingObjectId] = useState<string | null>(null);

  const [extraItems, setExtraItems] = useState<TapdTodoItem[]>([]);
  const [loadedPage, setLoadedPage] = useState(1);
  const [extraHasMore, setExtraHasMore] = useState<boolean | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  // Hydrate persisted device preferences once ready
  useEffect(() => {
    if (prefsHydrated || viewSettings.status === "loading") return;
    setPrefsHydrated(true);
    if (viewSettings.status === "ready") {
      setTimeFilter(viewSettings.values.timeFilter);
      setOrder(viewSettings.values.order);
      if (!isWorkspacePanel) {
        if (viewSettings.values.projectId) setProjectFilter(viewSettings.values.projectId);
        if (viewSettings.values.typeFilter) setTypeFilter(viewSettings.values.typeFilter);
      }
    }
  }, [prefsHydrated, viewSettings, isWorkspacePanel]);

  const persistView = (
    patch: Partial<{
      timeFilter: "all" | "current-year";
      order: "due" | "updated";
      projectId: string | null;
      typeFilter: string;
    }>,
  ) => {
    if (patch.timeFilter !== undefined) setTimeFilter(patch.timeFilter);
    if (patch.order !== undefined) setOrder(patch.order);
    if (patch.projectId !== undefined) setProjectFilter(patch.projectId ?? "");
    if (patch.typeFilter !== undefined) setTypeFilter(patch.typeFilter);
    if (viewSettings.status === "ready") {
      void viewSettings.save({ ...viewSettings.values, ...patch }, viewSettings.revision);
    }
  };

  // Notify WorkspacePanel tab state persistence only when serialized state changes
  const onPanelStateChangeRef = useRef(onPanelStateChange);
  onPanelStateChangeRef.current = onPanelStateChange;
  const lastPanelStateKeyRef = useRef("");
  const effectiveSelected = selectedTarget?.parentStory ? null : selectedTarget;
  const panelStateKey = JSON.stringify({
    projectId: projectFilter || null,
    typeFilter,
    selected: effectiveSelected
      ? {
          id: effectiveSelected.id,
          kind: effectiveSelected.kind,
          typeLabel: effectiveSelected.typeLabel,
          project: effectiveSelected.project,
        }
      : null,
  });
  useEffect(() => {
    if (!onPanelStateChangeRef.current || lastPanelStateKeyRef.current === panelStateKey) return;
    lastPanelStateKeyRef.current = panelStateKey;
    onPanelStateChangeRef.current({
      projectId: projectFilter || null,
      typeFilter,
      selected: effectiveSelected,
    });
  }, [panelStateKey, projectFilter, typeFilter, effectiveSelected]);

  const updatedYear = useMemo(
    () => (timeFilter === "current-year" ? new Date().getFullYear() : undefined),
    [timeFilter],
  );

  // Debounce search query
  useEffect(() => {
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setSearchQuery(searchDraft.trim());
    }, 240);
    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    };
  }, [searchDraft]);

  const connectionQuery = useQuery({
    queryKey: tapdKeys.connection(host.id),
    queryFn: () => fetchConnection({}),
  });
  const account = connectionQuery.data?.account ?? null;

  // Handle screen launch params (`q`, `objectId`, or `projectId`+`kind`+`id`)
  const paramKey = JSON.stringify({
    q: params?.q ?? "",
    objectId: params?.objectId ?? "",
    projectId: params?.projectId ?? "",
    kind: params?.kind ?? "",
    id: params?.id ?? "",
  });
  useEffect(() => {
    if (!account || !params || paramKey === appliedParamKeyRef.current) return;
    appliedParamKeyRef.current = paramKey;

    if (typeof params.q === "string" && params.q.trim()) {
      setSearchDraft(params.q);
      setSearchQuery(params.q.trim());
      setSelectedTarget(null);
      setDetailExpanded(false);
      return;
    }

    if (params.objectId && params.objectId.trim()) {
      const targetObjectId = params.objectId.trim().toUpperCase();
      setResolvingObjectId(targetObjectId);
      void resolveObject({ objectId: targetObjectId })
        .then(unwrapTapdResult)
        .then((resolved) => {
          if (resolved) {
            setSelectedTarget({
              id: resolved.id,
              kind: resolved.kind,
              project: resolved.project,
              typeLabel: resolved.typeLabel,
            });
          } else {
            setSearchDraft(targetObjectId);
            setSearchQuery(targetObjectId);
            toast.show(`未在可访问项目中找到 ${targetObjectId}`, { variant: "info" });
          }
        })
        .catch((error) => {
          toast.error(errorMessage(error));
        })
        .finally(() => {
          setResolvingObjectId(null);
        });
      return;
    }

    if (params.projectId && params.kind && params.id) {
      const validProject = tapdTaskIdSchema.safeParse(params.projectId);
      const validKind = tapdWorkItemKindSchema.safeParse(params.kind);
      const validId = tapdTaskIdSchema.safeParse(params.id);
      if (validProject.success && validKind.success && validId.success) {
        setSelectedTarget({
          id: validId.data,
          kind: validKind.data,
          project: { id: validProject.data, name: `项目 ${validProject.data}` },
        });
      }
    }
  }, [account, params, paramKey, resolveObject, toast]);

  const filterKey: TodoFilterKey = useMemo(
    () => ({
      projectId: projectFilter,
      type: typeFilter,
      updatedYear,
      order,
      query: searchQuery,
    }),
    [projectFilter, typeFilter, updatedYear, order, searchQuery],
  );
  const filterKeyString = JSON.stringify(filterKey);

  useEffect(() => {
    setExtraItems([]);
    setLoadedPage(1);
    setExtraHasMore(null);
    setLoadMoreError(null);
  }, [filterKeyString]);

  const projectsQuery = useQuery({
    queryKey: tapdKeys.projects(host.id),
    enabled: Boolean(account),
    queryFn: async () => unwrapTapdResult(await fetchProjects({})),
    staleTime: 5 * 60 * 1000,
  });

  const todoQueryKey = tapdKeys.todos(host.id, filterKey);
  const todoQuery = useQuery({
    queryKey: todoQueryKey,
    enabled: Boolean(account),
    queryFn: async () =>
      unwrapTapdResult(
        await fetchTodos({
          ...(filterKey.projectId ? { projectId: filterKey.projectId } : {}),
          ...(filterKey.type ? { type: filterKey.type } : {}),
          ...(filterKey.updatedYear !== undefined
            ? { updatedYear: filterKey.updatedYear }
            : {}),
          ...(filterKey.query ? { query: filterKey.query } : {}),
          order: filterKey.order,
          page: 1,
          refresh: false,
        }),
      ),
    refetchInterval: (query) => (query.state.data?.progress.loading ? 800 : false),
  });

  const snapshot = todoQuery.data;
  const projectCounts = snapshot?.projectCounts ?? {};

  const projects: TapdProject[] = useMemo(() => {
    const list = [...(projectsQuery.data ?? [])];
    list.sort((a, b) => {
      const countDiff = (projectCounts[b.id] ?? 0) - (projectCounts[a.id] ?? 0);
      if (countDiff !== 0) return countDiff;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [projectsQuery.data, projectCounts]);

  // Keep deep-link target project name synced once projects finish loading
  useEffect(() => {
    if (!selectedTarget || projects.length === 0) return;
    const matched = projects.find((proj) => proj.id === selectedTarget.project.id);
    if (matched && matched.name !== selectedTarget.project.name) {
      setSelectedTarget((prev) =>
        prev && prev.project.id === matched.id ? { ...prev, project: matched } : prev,
      );
    }
  }, [projects, selectedTarget]);

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const nextProjects = unwrapTapdResult(await fetchProjects({}));
      const nextTodos = unwrapTapdResult(
        await fetchTodos({
          ...(filterKey.projectId ? { projectId: filterKey.projectId } : {}),
          ...(filterKey.type ? { type: filterKey.type } : {}),
          ...(filterKey.updatedYear !== undefined
            ? { updatedYear: filterKey.updatedYear }
            : {}),
          ...(filterKey.query ? { query: filterKey.query } : {}),
          order: filterKey.order,
          page: 1,
          refresh: true,
        }),
      );
      return { nextProjects, nextTodos };
    },
    onSuccess: ({ nextProjects, nextTodos }) => {
      setExtraItems([]);
      setLoadedPage(1);
      setExtraHasMore(null);
      setLoadMoreError(null);
      queryClient.setQueryData(tapdKeys.projects(host.id), nextProjects);
      queryClient.setQueryData(todoQueryKey, nextTodos);
    },
  });

  const loadMoreMutation = useMutation({
    mutationFn: async () => {
      const nextPage = loadedPage + 1;
      return {
        nextPage,
        result: unwrapTapdResult(
          await fetchTodos({
            ...(filterKey.projectId ? { projectId: filterKey.projectId } : {}),
            ...(filterKey.type ? { type: filterKey.type } : {}),
            ...(filterKey.updatedYear !== undefined
              ? { updatedYear: filterKey.updatedYear }
              : {}),
            ...(filterKey.query ? { query: filterKey.query } : {}),
            order: filterKey.order,
            page: nextPage,
            refresh: false,
          }),
        ),
      };
    },
    onSuccess: ({ nextPage, result }) => {
      setLoadedPage(nextPage);
      setExtraHasMore(result.hasMore);
      setLoadMoreError(null);
      setExtraItems((prev) => [...prev, ...result.items]);
    },
    onError: (error) => setLoadMoreError(errorMessage(error)),
  });

  const items = useMemo(() => {
    const merged: TapdTodoItem[] = [];
    const seen = new Set<string>();
    for (const item of [...(snapshot?.items ?? []), ...extraItems]) {
      const key = `${item.project.id}/${item.kind}/${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }, [snapshot?.items, extraItems]);

  const isNarrow = layout.compact || (containerWidth > 0 && containerWidth < 680);
  const isSplit =
    !layout.compact && !isWorkspacePanel && containerWidth >= 900 && !detailExpanded;

  // Auto-select first todo in split view when none is selected
  useEffect(() => {
    if (!isSplit || selectedTarget || resolvingObjectId || items.length === 0) return;
    const first = items[0];
    setSelectedTarget({
      id: first.id,
      project: first.project,
      kind: first.kind,
      typeLabel: first.typeLabel,
    });
  }, [isSplit, selectedTarget, resolvingObjectId, items]);

  const listScope = useActionScope("tapd-list", {
    active:
      Boolean(account) &&
      !accountModalOpen &&
      !projectPickerOpen &&
      !filterOpen &&
      (isSplit || !selectedTarget),
  });
  useActionHandler(
    "search.focus",
    () => {
      searchRef.current?.focus();
    },
    { scope: listScope },
  );
  useActionHandler(
    "list.refresh",
    () => {
      if (!refreshMutation.isPending) refreshMutation.mutate();
    },
    { scope: listScope },
  );
  const stepSelection = (delta: 1 | -1) => {
    if (items.length === 0) return;
    const currentIndex = selectedTarget
      ? items.findIndex(
          (item) =>
            item.project.id === selectedTarget.project.id &&
            item.kind === selectedTarget.kind &&
            item.id === selectedTarget.id,
        )
      : -1;
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + delta + items.length) % items.length;
    const next = items[nextIndex];
    setSelectedTarget({
      id: next.id,
      project: next.project,
      kind: next.kind,
      typeLabel: next.typeLabel,
    });
    listRef.current?.scrollToIndex({
      index: nextIndex,
      viewPosition: 0.35,
      animated: true,
    });
  };
  useActionHandler("list.next", () => stepSelection(1), { scope: listScope });
  useActionHandler("list.prev", () => stepSelection(-1), { scope: listScope });

  const handleLayout = (event: LayoutChangeEvent) => {
    const w = Math.round(event.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - containerWidth) > 2) {
      setContainerWidth(w);
    }
  };

  const handleQuickCopy = async (objectId: string) => {
    try {
      await copyText(objectId);
      toast.show(`已复制 ${objectId}`, { variant: "success" });
    } catch {
      toast.error("复制失败");
    }
  };

  const handleBackFromDetail = () => {
    if (selectedTarget?.parentStory) {
      setSelectedTarget(selectedTarget.parentStory.target);
      return;
    }
    setSelectedTarget(null);
    setDetailExpanded(false);
  };

  const clearAllFilters = () => {
    setSearchDraft("");
    setSearchQuery("");
    persistView({ projectId: null, typeFilter: "", timeFilter: "all", order: "due" });
  };

  if (connectionQuery.isLoading) {
    return (
      <View
        onLayout={handleLayout}
        style={{ flex: 1, backgroundColor: theme.colors.surface0, padding: 16 }}
      >
        <SkeletonList theme={theme} rows={6} />
      </View>
    );
  }

  if (connectionQuery.isError) {
    return (
      <View
        onLayout={handleLayout}
        style={{ flex: 1, backgroundColor: theme.colors.surface0, padding: 16 }}
      >
        <ErrorBanner
          theme={theme}
          message={errorMessage(connectionQuery.error)}
          onRetry={() => void connectionQuery.refetch()}
        />
      </View>
    );
  }

  if (!account) {
    return (
      <View onLayout={handleLayout} style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <ConnectionPanel
          theme={theme}
          host={host}
          layout={layout}
          onConnected={() => {
            setSelectedTarget(null);
            setDetailExpanded(false);
          }}
        />
      </View>
    );
  }

  // Non-split drill-down detail view
  if (!isSplit && selectedTarget) {
    return (
      <View
        onLayout={handleLayout}
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      >
        <DetailView
          theme={theme}
          hostId={host.id}
          layout={layout}
          target={selectedTarget}
          currentAccountName={account.name}
          embedded={false}
          expanded={detailExpanded}
          onToggleExpand={
            !layout.compact && !isWorkspacePanel && containerWidth >= 900
              ? () => setDetailExpanded(false)
              : undefined
          }
          onBack={handleBackFromDetail}
          onOpenRelatedTask={setSelectedTarget}
          onStatusChanged={() => {
            void queryClient.invalidateQueries({ queryKey: ["tapd", host.id, "todos"] });
          }}
        />
      </View>
    );
  }

  const progress = snapshot?.progress;
  const isScanning = Boolean(progress?.loading);
  const scanRatio =
    isScanning && progress?.total && progress.total > 0
      ? Math.max(0.04, Math.min(1, progress.finished / progress.total))
      : 0;
  const count = snapshot?.count ?? 0;
  const hasMore = !isScanning && (extraHasMore ?? snapshot?.hasMore ?? false);
  const failedProjects = snapshot?.failedProjects ?? [];
  const failedCount = snapshot?.failures ?? 0;
  const isCustomType = Boolean(
    typeFilter && !CATEGORY_TABS.some(([key]) => key === typeFilter),
  );
  const hasActiveFilters = Boolean(
    projectFilter || typeFilter || timeFilter !== "all" || searchQuery,
  );
  const extraFilterCount =
    (timeFilter !== "all" ? 1 : 0) + (order !== "due" ? 1 : 0) + (isCustomType ? 1 : 0);
  const selectedProjectLabel =
    projects.find((proj) => proj.id === projectFilter)?.name ?? "全部项目";

  const footerText = (() => {
    if (refreshMutation.isPending) return "正在刷新待办…";
    if (!snapshot) return todoQuery.isLoading ? "正在加载待办…" : "";
    if (isScanning) {
      return progress?.total == null
        ? "正在获取项目…"
        : `已找到 ${count} 条 · ${progress.finished}/${progress.total} 个项目`;
    }
    const freshness = snapshot.updatedAt
      ? ` · ${formatRelativeTime(snapshot.updatedAt)}`
      : "";
    return `共 ${count} 条待办${freshness}`;
  })();

  const failedBannerMessage = (() => {
    if (failedCount <= 0) return "";
    if (failedProjects.length === 0) {
      return `${failedCount} 个项目有待办未能加载，可刷新重试。`;
    }
    const names = failedProjects
      .slice(0, 3)
      .map((proj) => proj.name)
      .join("、");
    return failedProjects.length > 3
      ? `${names} 等 ${failedProjects.length} 个项目有待办未能加载，可刷新重试。`
      : `${names} 有待办未能加载，可刷新重试。`;
  })();

  const isExpiredTokenError =
    todoQuery.error instanceof TapdRpcError && todoQuery.error.code === "credentials";

  // Compact 3-Row Paseo-native header matching paseo-gitea-browser
  const paneHeaderNode = (
    <View
      style={{
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 8,
        gap: 8,
        borderBottomWidth: 1,
        borderBottomColor: hairline(theme),
        backgroundColor: theme.colors.surface0,
      }}
    >
      {/* Row 1: borderless category tabs + quiet Refresh + circular Account avatar */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        {CATEGORY_TABS.map(([id, label]) => {
          const active = typeFilter === id;
          return (
            <Pressable
              key={id || "__all__"}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => persistView({ typeFilter: id })}
              style={(state) => ({
                paddingHorizontal: isNarrow ? 8 : 9,
                paddingVertical: 5,
                borderRadius: RADIUS.pill,
                backgroundColor: active
                  ? theme.colors.surface2
                  : state.pressed
                    ? pressedFill(theme)
                    : isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
              })}
            >
              <Text
                style={{
                  color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                  fontSize: fs.sm,
                  fontWeight: active ? "500" : "400",
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}

        <View style={{ flex: 1 }} />

        <ActionButton
          theme={theme}
          icon="RefreshCw"
          variant="ghost"
          size="sm"
          accessibilityLabel="刷新待办"
          loading={refreshMutation.isPending}
          disabled={isScanning}
          onPress={() => refreshMutation.mutate()}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`账号：${account.name}`}
          onPress={() => setAccountModalOpen(true)}
          style={(state) => ({
            marginLeft: 2,
            borderRadius: 12,
            opacity: state.pressed ? 0.72 : isHovered(state) ? 0.88 : 1,
          })}
        >
          <InitialAvatar theme={theme} name={account.name} size={24} />
        </Pressable>
      </View>

      {/* Row 2: Integrated 32px search bar + Shortcut hint + ListFilter button */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: hairline(theme),
          borderRadius: RADIUS.sm,
          paddingHorizontal: 9,
          minHeight: 32,
        }}
      >
        <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
        <TextInput
          ref={searchRef}
          value={searchDraft}
          onChangeText={setSearchDraft}
          placeholder="搜索标题、对象 ID 或项目…"
          placeholderTextColor={theme.colors.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => setSearchQuery(searchDraft.trim())}
          style={{
            flex: 1,
            color: theme.colors.foreground,
            fontSize: fs.sm,
            paddingVertical: 4,
            minWidth: 0,
          }}
        />
        {searchDraft ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清除搜索"
            hitSlop={4}
            onPress={() => {
              setSearchDraft("");
              setSearchQuery("");
            }}
          >
            <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : !isNarrow && typeof Shortcut === "function" ? (
          <Shortcut action="search.focus" />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="筛选与排序"
          hitSlop={4}
          onPress={() => setFilterOpen(true)}
          style={(state) => ({
            width: 24,
            height: 24,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: state.pressed
              ? pressedFill(theme)
              : isHovered(state)
                ? hoverFill(theme)
                : "transparent",
          })}
        >
          <Icon
            name="ListFilter"
            size={13}
            color={
              extraFilterCount > 0 ? theme.colors.foreground : theme.colors.foregroundMuted
            }
          />
          {extraFilterCount > 0 ? (
            <View
              style={{
                position: "absolute",
                top: 3,
                right: 3,
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: theme.colors.accent,
              }}
            />
          ) : null}
        </Pressable>
      </View>

      {/* Row 3: Borderless scope & quick-filter strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 4, alignItems: "center" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`选择项目，当前：${selectedProjectLabel}`}
          onPress={() => setProjectPickerOpen(true)}
          style={(state) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 7,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: state.pressed
              ? pressedFill(theme)
              : isHovered(state)
                ? hoverFill(theme)
                : "transparent",
            maxWidth: 168,
          })}
        >
          <Icon name="FolderKanban" size={13} color={theme.colors.foregroundMuted} />
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{
              color: theme.colors.foreground,
              fontSize: fs.sm - 1,
              fontWeight: "500",
              flexShrink: 1,
            }}
          >
            {selectedProjectLabel}
          </Text>
          <Icon name="ChevronDown" size={11} color={theme.colors.foregroundMuted} />
        </Pressable>

        <View
          style={{
            width: 1,
            height: 12,
            backgroundColor: hairline(theme),
            marginHorizontal: 2,
          }}
        />

        {(
          [
            ["due", "按截止"],
            ["updated", "按更新"],
          ] as const
        ).map(([val, label]) => {
          const active = order === val;
          return (
            <Pressable
              key={val}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => persistView({ order: val })}
              style={(state) => ({
                paddingHorizontal: 8,
                paddingVertical: 3.5,
                borderRadius: RADIUS.pill,
                backgroundColor: active
                  ? theme.colors.surface2
                  : state.pressed
                    ? pressedFill(theme)
                    : isHovered(state)
                      ? hoverFill(theme)
                      : "transparent",
              })}
            >
              <Text
                style={{
                  color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                  fontSize: fs.sm - 1,
                  fontWeight: active ? "500" : "400",
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: timeFilter === "current-year" }}
          onPress={() =>
            persistView({ timeFilter: timeFilter === "current-year" ? "all" : "current-year" })
          }
          style={(state) => ({
            paddingHorizontal: 8,
            paddingVertical: 3.5,
            borderRadius: RADIUS.pill,
            backgroundColor:
              timeFilter === "current-year"
                ? theme.colors.surface2
                : state.pressed
                  ? pressedFill(theme)
                  : isHovered(state)
                    ? hoverFill(theme)
                    : "transparent",
          })}
        >
          <Text
            style={{
              color:
                timeFilter === "current-year"
                  ? theme.colors.foreground
                  : theme.colors.foregroundMuted,
              fontSize: fs.sm - 1,
              fontWeight: timeFilter === "current-year" ? "500" : "400",
            }}
          >
            今年更新
          </Text>
        </Pressable>

        {isCustomType ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`移除类型 ${TYPE_LABELS[typeFilter] ?? typeFilter}`}
            onPress={() => persistView({ typeFilter: "" })}
            style={(state) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
              opacity: state.pressed ? 0.72 : isHovered(state) ? 0.88 : 1,
            })}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: fs.sm - 1 }}>
              {TYPE_LABELS[typeFilter] ?? typeFilter}
            </Text>
            <Icon name="X" size={10} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : null}

        {hasActiveFilters ? (
          <Pressable
            accessibilityRole="button"
            onPress={clearAllFilters}
            style={(state) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: isHovered(state) ? hoverFill(theme) : "transparent",
            })}
          >
            <Icon name="RotateCcw" size={11} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
              重置
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Razor-thin 2px scan progress bar */}
      {isScanning ? (
        <View
          style={{
            height: 2,
            borderRadius: 1,
            backgroundColor: theme.colors.surface2,
            overflow: "hidden",
            marginTop: 2,
          }}
        >
          <View
            style={{
              height: 2,
              width: `${Math.round((scanRatio || 0.15) * 100)}%`,
              backgroundColor: theme.colors.accent,
            }}
          />
        </View>
      ) : null}
    </View>
  );

  const listBody = (
    <FlatList
      ref={listRef}
      style={{ flex: 1, minHeight: 0 }}
      data={items}
      keyExtractor={(item) => `${item.project.id}/${item.kind}/${item.id}`}
      keyboardShouldPersistTaps="handled"
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        listRef.current?.scrollToOffset({
          offset: Math.max(0, averageItemLength * index),
          animated: false,
        });
        setTimeout(() => {
          listRef.current?.scrollToIndex({
            index,
            viewPosition: 0.35,
            animated: true,
          });
        }, 48);
      }}
      contentContainerStyle={{
        padding: isSplit ? 6 : isNarrow ? 6 : 16,
        gap: 2,
        flexGrow: items.length === 0 ? 1 : undefined,
      }}
      ListHeaderComponent={
        <View style={{ gap: 6, marginBottom: resolvingObjectId || failedCount > 0 || refreshMutation.isError || todoQuery.isError ? 6 : 0 }}>
          {resolvingObjectId ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: RADIUS.sm,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <ActivityIndicator size="small" color={theme.colors.accent} />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                正在定位 {resolvingObjectId}…
              </Text>
            </View>
          ) : null}

          {failedBannerMessage ? (
            <WarningBanner
              theme={theme}
              message={failedBannerMessage}
              actionLabel="重试"
              onAction={() => refreshMutation.mutate()}
            />
          ) : null}

          {refreshMutation.isError ? (
            <ErrorBanner
              theme={theme}
              message={errorMessage(refreshMutation.error)}
              onRetry={() => refreshMutation.mutate()}
            />
          ) : null}

          {todoQuery.isError ? (
            <ErrorBanner
              theme={theme}
              message={errorMessage(todoQuery.error)}
              actionLabel={isExpiredTokenError ? "重新连接" : "重试"}
              onRetry={() => {
                if (isExpiredTokenError) setAccountModalOpen(true);
                else void todoQuery.refetch();
              }}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        todoQuery.isLoading ? (
          <SkeletonList theme={theme} rows={7} />
        ) : !todoQuery.isError && !isScanning && failedCount === 0 ? (
          <EmptyState
            theme={theme}
            icon="Inbox"
            title="没有符合条件的待办"
            description={
              hasActiveFilters
                ? "试试调整筛选条件或清空搜索关键词。"
                : "当前账号下暂无待办项。"
            }
            actionLabel={hasActiveFilters ? "重置筛选" : undefined}
            onAction={hasActiveFilters ? clearAllFilters : undefined}
          />
        ) : null
      }
      renderItem={({ item }) => {
        const isSelected = Boolean(
          isSplit &&
            selectedTarget &&
            selectedTarget.project.id === item.project.id &&
            selectedTarget.kind === item.kind &&
            selectedTarget.id === item.id,
        );
        return (
          <TodoFeedItem
            theme={theme}
            item={item}
            showProject={!projectFilter}
            selected={isSelected}
            isNarrow={isNarrow}
            onOpen={() =>
              setSelectedTarget({
                id: item.id,
                project: item.project,
                kind: item.kind,
                typeLabel: item.typeLabel,
              })
            }
            onCopyId={(objectId) => void handleQuickCopy(objectId)}
          />
        );
      }}
      ListFooterComponent={
        loadMoreError ? (
          <View style={{ paddingTop: 6 }}>
            <ErrorBanner
              theme={theme}
              message={loadMoreError}
              onRetry={() => loadMoreMutation.mutate()}
            />
          </View>
        ) : null
      }
    />
  );

  const footerNode =
    footerText || hasMore ? (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingVertical: 7,
          paddingHorizontal: 12,
          borderTopWidth: 1,
          borderTopColor: hairline(theme),
          backgroundColor: theme.colors.surface0,
        }}
      >
        <Text
          numberOfLines={1}
          style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}
        >
          {footerText}
        </Text>
        {hasMore ? (
          <ActionButton
            theme={theme}
            label="显示更多"
            variant="ghost"
            size="sm"
            loading={loadMoreMutation.isPending}
            onPress={() => loadMoreMutation.mutate()}
          />
        ) : null}
      </View>
    ) : null;

  return (
    <View
      onLayout={handleLayout}
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
    >
      {isSplit ? (
        <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
          {/* Left Pane: fixed 360px matching paseo-gitea-browser */}
          <View
            style={{
              width: 360,
              borderRightWidth: 1,
              borderRightColor: hairline(theme),
              backgroundColor: theme.colors.surface0,
              minHeight: 0,
            }}
          >
            {paneHeaderNode}
            {listBody}
            {footerNode}
          </View>

          {/* Right Pane: starts cleanly from y=0 */}
          <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            {selectedTarget ? (
              <DetailView
                theme={theme}
                hostId={host.id}
                layout={layout}
                target={selectedTarget}
                currentAccountName={account.name}
                embedded
                expanded={false}
                onToggleExpand={() => setDetailExpanded(true)}
                onBack={handleBackFromDetail}
                onOpenRelatedTask={setSelectedTarget}
                onStatusChanged={() => {
                  void queryClient.invalidateQueries({ queryKey: ["tapd", host.id, "todos"] });
                }}
              />
            ) : (
              <EmptyState
                theme={theme}
                icon="ListTodo"
                title="选择一条待办查看详情"
                description="点击左侧待办查看对象 ID、属性、描述与评论，或直接流转状态。"
              />
            )}
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, minHeight: 0 }}>
          {paneHeaderNode}
          <View style={{ flex: 1, minHeight: 0, alignItems: "center" }}>
            <View style={{ flex: 1, width: "100%", maxWidth: isWorkspacePanel ? undefined : 820, minHeight: 0 }}>
              {listBody}
            </View>
          </View>
          {footerNode}
        </View>
      )}

      {/* Modals */}
      <SearchablePickerModal
        theme={theme}
        title="选择项目"
        modalIcon="FolderKanban"
        itemIcon="FolderKanban"
        open={projectPickerOpen}
        onOpenChange={setProjectPickerOpen}
        options={[
          {
            value: "",
            label: "全部项目",
            hint: "跨全部参与的 TAPD 项目聚合",
            badge: snapshot ? `${Object.values(projectCounts).reduce((a, b) => a + b, 0)}` : undefined,
            badgeTone: "muted",
          },
          ...projects.map((proj) => {
            const projCount = projectCounts[proj.id] ?? 0;
            return {
              value: proj.id,
              label: proj.name,
              hint: `ID: ${proj.id}`,
              badge: projCount > 0 ? `${projCount}` : undefined,
              badgeTone: projCount > 0 ? ("accent" as const) : ("muted" as const),
            };
          }),
        ]}
        selected={[projectFilter]}
        placeholder="搜索项目名称或 ID"
        onConfirm={([picked]) => {
          persistView({ projectId: picked || null });
        }}
      />

      <FilterModal
        theme={theme}
        open={filterOpen}
        onOpenChange={setFilterOpen}
        order={order}
        timeFilter={timeFilter}
        typeFilter={typeFilter}
        availableTypes={snapshot?.types ?? []}
        onChangeOrder={(next) => persistView({ order: next })}
        onChangeTimeFilter={(next) => persistView({ timeFilter: next })}
        onChangeTypeFilter={(next) => persistView({ typeFilter: next })}
        onClearAll={clearAllFilters}
      />

      <AccountModal
        theme={theme}
        host={host}
        account={account}
        open={accountModalOpen}
        onOpenChange={setAccountModalOpen}
        onChanged={() => {
          setSelectedTarget(null);
          setDetailExpanded(false);
        }}
        onDisconnected={() => {
          setSelectedTarget(null);
          setDetailExpanded(false);
          setExtraItems([]);
          setLoadedPage(1);
          setExtraHasMore(null);
          persistView({ projectId: null, typeFilter: "" });
        }}
      />
    </View>
  );
}
