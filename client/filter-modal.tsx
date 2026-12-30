import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Modal } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { TYPE_LABELS } from "../shared/tapd-helpers";
import {
  fontSizes,
  hairline,
  hoverFill,
  isHovered,
  pressedFill,
  RADIUS,
  softToneColors,
} from "./design";
import { ActionButton } from "./ui-parts";

type Theme = PluginHostProps["theme"];

const BASE_TYPES = ["STORY", "BUG", "TASK", "ITEM"];

export function FilterModal({
  theme,
  open,
  onOpenChange,
  order,
  timeFilter,
  typeFilter,
  availableTypes,
  onChangeOrder,
  onChangeTimeFilter,
  onChangeTypeFilter,
  onClearAll,
}: {
  theme: Theme;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: "due" | "updated";
  timeFilter: "all" | "current-year";
  typeFilter: string;
  availableTypes: string[];
  onChangeOrder: (next: "due" | "updated") => void;
  onChangeTimeFilter: (next: "all" | "current-year") => void;
  onChangeTypeFilter: (next: string) => void;
  onClearAll: () => void;
}) {
  const fs = fontSizes(theme);
  const accentColors = softToneColors(theme, "accent");

  const chip = (key: string, label: string, active: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={(state) => ({
        paddingHorizontal: 11,
        paddingVertical: 5.5,
        borderRadius: RADIUS.pill,
        backgroundColor: active
          ? accentColors.bg
          : state.pressed
            ? pressedFill(theme)
            : isHovered(state)
              ? hoverFill(theme)
              : theme.colors.surface2,
      })}
    >
      <Text
        style={{
          color: active ? accentColors.fg : theme.colors.foreground,
          fontSize: fs.sm,
          fontWeight: active ? "500" : "400",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const types = Array.from(
    new Set([...BASE_TYPES, ...availableTypes, ...(typeFilter ? [typeFilter] : [])]),
  );

  return (
    <Modal title="筛选与排序" open={open} onOpenChange={onOpenChange}>
      <Modal.Content style={{ backgroundColor: theme.colors.surface1 }}>
        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, fontWeight: "500" }}>
            排序方式
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {chip("due", "预计结束", order === "due", () => onChangeOrder("due"))}
            {chip("updated", "最近更新", order === "updated", () => onChangeOrder("updated"))}
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, fontWeight: "500" }}>
            更新时间
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {chip("all", "全部时间", timeFilter === "all", () => onChangeTimeFilter("all"))}
            {chip("current-year", "今年更新", timeFilter === "current-year", () =>
              onChangeTimeFilter("current-year"),
            )}
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, fontWeight: "500" }}>
            待办类型
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {chip("__all__", "全部类型", typeFilter === "", () => onChangeTypeFilter(""))}
            {types.map((type) =>
              chip(type, TYPE_LABELS[type] ?? type, typeFilter === type, () =>
                onChangeTypeFilter(type),
              ),
            )}
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: hairline(theme),
          }}
        >
          <ActionButton
            theme={theme}
            label="清除全部"
            variant="ghost"
            size="sm"
            onPress={onClearAll}
          />
          <ActionButton
            theme={theme}
            label="完成"
            variant="primary"
            size="sm"
            onPress={() => onOpenChange(false)}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}
