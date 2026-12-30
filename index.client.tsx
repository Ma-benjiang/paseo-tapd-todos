import {
  useTabState,
  type PluginClientContext,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  type PluginWorkspacePanelProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect } from "react";
import { z } from "zod";
import { TapdSettingsScreen } from "./client/connection-view";
import type { DetailTarget } from "./client/detail-view";
import { TAPD_ICON } from "./client/icons";
import { TapdApp } from "./client/tapd-app";
import {
  tapdAttachmentSource,
  tapdProjectSchema,
  tapdTaskIdSchema,
  tapdWorkItemKindSchema,
} from "./shared/tapd-contracts";
import { formatObjectId, parseObjectIdFilter } from "./shared/tapd-helpers";

const panelTabStateSchema = z.object({
  projectId: z.string().nullable().optional(),
  typeFilter: z.string().optional(),
  selected: z
    .object({
      id: tapdTaskIdSchema,
      kind: tapdWorkItemKindSchema,
      typeLabel: z.string().optional(),
      project: tapdProjectSchema,
    })
    .nullable()
    .optional(),
});

const DEFAULT_TAB_STATE: z.infer<typeof panelTabStateSchema> = {};

function TapdScreen(props: PluginScreenProps) {
  return (
    <TapdApp
      theme={props.theme}
      host={props.host}
      layout={props.layout}
      params={props.params}
    />
  );
}

function TapdWorkspacePanel(props: PluginWorkspacePanelProps) {
  const [tabState] = useTabState(
    props.tab,
    panelTabStateSchema,
    DEFAULT_TAB_STATE,
  );
  const { setTitle, setState } = props.tab;
  const handlePanelStateChange = useCallback(
    (next: { projectId: string | null; typeFilter: string; selected: DetailTarget | null }) => {
      setState({
        projectId: next.projectId,
        typeFilter: next.typeFilter,
        selected: next.selected
          ? {
              id: next.selected.id,
              kind: next.selected.kind,
              ...(next.selected.typeLabel !== undefined
                ? { typeLabel: next.selected.typeLabel }
                : {}),
              project: next.selected.project,
            }
          : null,
      });
    },
    [setState],
  );
  const selected = tabState.selected ?? null;

  useEffect(() => {
    if (selected) {
      setTitle?.(formatObjectId(selected.kind, selected.id));
    } else {
      setTitle?.(null);
    }
  }, [selected?.kind, selected?.id, setTitle]);

  const initialSelected: DetailTarget | null = selected
    ? {
        id: selected.id,
        kind: selected.kind,
        typeLabel: selected.typeLabel,
        project: selected.project,
      }
    : null;

  return (
    <TapdApp
      theme={props.theme}
      host={props.host}
      layout={props.layout}
      isWorkspacePanel
      initialProjectFilter={tabState.projectId ?? undefined}
      initialTypeFilter={tabState.typeFilter}
      initialSelectedTarget={initialSelected}
      onPanelStateChange={handlePanelStateChange}
    />
  );
}

function TapdSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon={TAPD_ICON}
      label="TAPD 待办"
      active={currentScreen?.screenId === "main"}
      onPress={() => openScreen({ screenId: "main" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const cleanups: (() => void | Promise<void>)[] = [];

  cleanups.push(
    client.addScreen({
      id: "main",
      title: "TAPD 待办",
      Component: TapdScreen,
    }),
  );

  cleanups.push(
    client.addSidebarHeaderItem({
      id: "tapd-todos",
      title: "TAPD 待办",
      Component: TapdSidebarItem,
    }),
  );

  cleanups.push(
    client.addWorkspacePanel({
      id: "tapd-todos",
      title: "TAPD 待办",
      icon: TAPD_ICON,
      locations: ["workspace", "explorer"],
      minWidth: 360,
      Component: TapdWorkspacePanel,
    }),
  );

  cleanups.push(
    client.addSettingsScreen({
      id: "connection",
      title: "TAPD 连接",
      icon: TAPD_ICON,
      Component: TapdSettingsScreen,
    }),
  );

  cleanups.push(
    client.addAction({
      id: "open",
      title: "打开 TAPD 待办",
      icon: TAPD_ICON,
      context: "global",
      run: ({ openScreen }) => openScreen({ screenId: "main" }),
    }),
  );

  cleanups.push(
    client.addAction({
      id: "search.focus",
      title: "聚焦 TAPD 待办搜索框",
      icon: "Search",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "list.refresh",
      title: "刷新 TAPD 待办",
      icon: "RefreshCw",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "list.next",
      title: "下一条 TAPD 待办",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "list.prev",
      title: "上一条 TAPD 待办",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "detail.copy-id",
      title: "复制 TAPD 对象 ID",
      icon: "Copy",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "detail.status",
      title: "打开 TAPD 状态流转",
      context: "global",
    }),
  );

  cleanups.push(
    client.addAction({
      id: "detail.back",
      title: "返回或关闭 TAPD 弹窗",
      context: "global",
    }),
  );

  cleanups.push(client.addKeybinding({ action: "open", combo: "Mod+Alt+T" }));
  cleanups.push(
    client.addKeybinding({
      action: "search.focus",
      combo: "Mod+F",
      when: { scope: "tapd-list" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "list.refresh",
      combo: "R",
      when: { scope: "tapd-list" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "list.next",
      combo: "J",
      when: { scope: "tapd-list" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "list.prev",
      combo: "K",
      when: { scope: "tapd-list" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "detail.copy-id",
      combo: "C",
      when: { scope: "tapd-detail" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "detail.status",
      combo: "S",
      when: { scope: "tapd-detail" },
    }),
  );
  cleanups.push(
    client.addKeybinding({
      action: "detail.back",
      combo: "Escape",
      when: { scope: "tapd-detail" },
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "open-tapd-todos",
      action: "open",
      keywords: ["tapd", "todo", "待办", "需求", "缺陷", "任务"],
    }),
  );

  cleanups.push(
    client.addCommandCenterItem({
      id: "open-tapd-panel",
      title: "在当前工作区打开 TAPD 待办面板",
      icon: TAPD_ICON,
      context: "workspace",
      keywords: ["tapd", "panel", "explorer", "待办"],
      onSelect: ({ workspaceLayout }) => {
        workspaceLayout.open({ panelId: "tapd-todos" });
      },
    }),
  );

  cleanups.push(client.addAttachmentSource(tapdAttachmentSource));

  if (client.addMarkdownMatcher) {
    cleanups.push(
      client.addMarkdownMatcher({
        id: "tapd-object-id",
        pattern: /\bTAPD-[RBT][1-9]\d{3,29}\b/i,
        style: { color: "accent", backgroundColor: "surface2" },
        onPress({ match, openScreen }) {
          openScreen({
            screenId: "main",
            params: { objectId: match.text.toUpperCase() },
          });
        },
      }),
    );
  }

  cleanups.push(
    client.addSlashCommand({
      name: "tapd",
      description: "打开 TAPD 我的待办或直接跳转对象 ID",
      argumentHint: "[关键词 或 TAPD-R/B/T编号]",
      context: "workspace",
      onSubmit: ({ args, openScreen }) => {
        const trimmed = args.trim();
        if (!trimmed) {
          openScreen({ screenId: "main" });
          return;
        }
        if (parseObjectIdFilter(trimmed)) {
          openScreen({
            screenId: "main",
            params: { objectId: trimmed.toUpperCase() },
          });
          return;
        }
        openScreen({
          screenId: "main",
          params: { q: trimmed },
        });
      },
    }),
  );

  return () => {
    for (const stop of cleanups.reverse()) {
      void stop();
    }
  };
}
