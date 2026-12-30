import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  borderAccent,
  fontSizes,
  hairline,
  hoverFill,
  isHovered,
  pressedFill,
  RADIUS,
  selectedFill,
  softToneColors,
  type SemanticTone,
} from "./design";

type Theme = PluginHostProps["theme"];

export function toneColor(theme: Theme, tone: SemanticTone): string {
  switch (tone) {
    case "good":
      return theme.colors.statusSuccess;
    case "bad":
      return theme.colors.statusDanger;
    case "warn":
      return theme.colors.statusWarning;
    case "accent":
      return theme.colors.accent;
    case "muted":
      return theme.colors.foregroundMuted;
    default:
      return theme.colors.foreground;
  }
}

export function ActionButton({
  theme,
  label,
  icon,
  afterIcon,
  variant = "outline",
  pill = true,
  size = "md",
  disabled = false,
  loading = false,
  accessibilityLabel,
  onPress,
  style,
}: {
  theme: Theme;
  label?: string;
  icon?: string;
  afterIcon?: string;
  variant?: "primary" | "secondary" | "tinted" | "outline" | "ghost" | "danger";
  pill?: boolean;
  size?: "sm" | "md";
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  onPress: (event: GestureResponderEvent) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const fs = fontSizes(theme);
  const tinted = softToneColors(theme, "accent");
  const isIconOnly = !label;
  const height = size === "sm" ? 28 : 32;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={(state) => {
        const hovered = isHovered(state);
        const pressed = state.pressed;
        const bg =
          variant === "primary"
            ? theme.colors.accent
            : variant === "danger"
              ? theme.colors.statusDanger
              : variant === "secondary"
                ? theme.colors.surface2
                : variant === "tinted"
                  ? pressed
                    ? selectedFill(theme)
                    : tinted.bg
                  : pressed
                    ? pressedFill(theme)
                    : hovered
                      ? hoverFill(theme)
                      : "transparent";
        const borderColor = variant === "outline" ? borderAccent(theme) : "transparent";
        return [
          {
            height,
            minHeight: height,
            width: isIconOnly ? height : undefined,
            paddingHorizontal: isIconOnly ? 0 : size === "sm" ? 10 : 14,
            borderRadius: pill ? RADIUS.pill : RADIUS.sm,
            backgroundColor: bg,
            borderWidth: variant === "outline" ? 1 : 0,
            borderColor,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            opacity: disabled ? 0.5 : pressed ? 0.82 : 1,
          },
          style,
        ];
      }}
    >
      {(state) => {
        const hovered = isHovered(state);
        const fg =
          variant === "primary"
            ? theme.colors.accentForeground
            : variant === "danger"
              ? theme.colors.surface0
              : variant === "tinted"
                ? tinted.fg
                : variant === "ghost"
                  ? hovered
                    ? theme.colors.foreground
                    : theme.colors.foregroundMuted
                  : theme.colors.foreground;
        return (
          <>
            {loading ? (
              <ActivityIndicator size="small" color={fg} />
            ) : icon ? (
              <Icon name={icon} size={size === "sm" ? 14 : 15} color={fg} />
            ) : null}
            {label ? (
              <Text
                numberOfLines={1}
                style={{
                  color: fg,
                  fontSize: size === "sm" ? fs.sm : fs.base,
                  fontWeight: "500",
                }}
              >
                {label}
              </Text>
            ) : null}
            {afterIcon && !loading ? <Icon name={afterIcon} size={12} color={fg} /> : null}
          </>
        );
      }}
    </Pressable>
  );
}

export function StatusPill({
  theme,
  icon,
  afterIcon,
  dotColor,
  label,
  tone = "muted",
  active = false,
  onPress,
  accessibilityLabel,
}: {
  theme: Theme;
  icon?: string;
  afterIcon?: string;
  dotColor?: string;
  label: string;
  tone?: SemanticTone;
  active?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  accessibilityLabel?: string;
}) {
  const fs = fontSizes(theme);
  const colors = softToneColors(theme, active ? "accent" : tone);
  const hasBorder = colors.border !== "transparent";
  const inner = (
    <>
      {dotColor ? (
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: dotColor,
          }}
        />
      ) : icon ? (
        <Icon name={icon} size={12} color={colors.fg} />
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          color: colors.fg,
          fontSize: fs.sm - 0.5,
          fontWeight: active ? "500" : "400",
        }}
      >
        {label}
      </Text>
      {afterIcon ? <Icon name={afterIcon} size={11} color={colors.fg} /> : null}
    </>
  );

  const baseStyle: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: 4.5,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: RADIUS.pill,
    borderWidth: hasBorder ? 1 : 0,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    maxWidth: 240,
  };

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        onPress={onPress}
        style={(state) => [
          baseStyle,
          { opacity: state.pressed ? 0.72 : isHovered(state) ? 0.88 : 1 },
        ]}
      >
        {inner}
      </Pressable>
    );
  }

  return <View style={baseStyle}>{inner}</View>;
}

export function InitialAvatar({
  theme,
  name,
  size = 20,
}: {
  theme: Theme;
  name: string;
  size?: number;
}) {
  const initial = (name.trim() || "?").slice(0, 1).toUpperCase();
  return (
    <View
      accessibilityLabel={name}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.colors.surface2,
        borderWidth: 1,
        borderColor: hairline(theme),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: Math.max(9, Math.floor(size * 0.48)),
          fontWeight: "500",
        }}
      >
        {initial}
      </Text>
    </View>
  );
}

export function CheckboxIndicator({
  theme,
  checked,
}: {
  theme: Theme;
  checked: boolean;
}) {
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: checked ? theme.colors.accent : borderAccent(theme),
        backgroundColor: checked ? theme.colors.accent : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Icon name="Check" size={11} color={theme.colors.accentForeground} /> : null}
    </View>
  );
}

export function RadioIndicator({
  theme,
  selected,
  color,
}: {
  theme: Theme;
  selected: boolean;
  color?: string;
}) {
  const activeColor = color ?? theme.colors.accent;
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: selected ? activeColor : borderAccent(theme),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {selected ? (
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: activeColor,
          }}
        />
      ) : null}
    </View>
  );
}

export interface PickerOption {
  value: string;
  label: string;
  hint?: string;
  icon?: string;
  badge?: string;
  badgeTone?: "accent" | "good" | "muted";
}

const MAX_PICKER_ROWS = 80;

export function SearchablePickerModal({
  theme,
  title,
  open,
  onOpenChange,
  options,
  selected,
  placeholder = "搜索…",
  emptyText = "没有匹配的项目",
  itemIcon,
  modalIcon,
  onConfirm,
}: {
  theme: Theme;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: PickerOption[];
  selected: string[];
  placeholder?: string;
  emptyText?: string;
  itemIcon?: string;
  modalIcon?: string;
  onConfirm: (values: string[]) => void;
}) {
  const fs = fontSizes(theme);
  const [query, setQuery] = useState("");
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setQuery("");
  }

  const filtered = useMemo(() => {
    const words = query.trim().toLowerCase();
    if (!words) return options;
    return options.filter((opt) =>
      `${opt.label} ${opt.hint ?? ""} ${opt.badge ?? ""}`.toLowerCase().includes(words),
    );
  }, [options, query]);

  const visible = filtered.slice(0, MAX_PICKER_ROWS);
  const hiddenCount = filtered.length - visible.length;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  return (
    <Modal
      title={title}
      icon={
        modalIcon ? (
          <Icon name={modalIcon} size={16} color={theme.colors.foregroundMuted} />
        ) : undefined
      }
      open={open}
      onOpenChange={onOpenChange}
    >
      <Modal.Content
        style={{ backgroundColor: theme.colors.surface1 }}
        contentContainerStyle={{ padding: 12, gap: 10 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 32,
            paddingHorizontal: 10,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={placeholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              flex: 1,
              color: theme.colors.foreground,
              fontSize: fs.base,
              paddingVertical: 4,
            }}
          />
          {query ? (
            <ActionButton
              theme={theme}
              icon="X"
              variant="ghost"
              size="sm"
              accessibilityLabel="清除搜索"
              onPress={() => setQuery("")}
            />
          ) : null}
        </View>

        {visible.length === 0 ? (
          <View style={{ paddingVertical: 28, alignItems: "center", gap: 6 }}>
            <Icon name="Inbox" size={20} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, fontWeight: "400" }}>
              {emptyText}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 2 }}>
            {visible.map((item) => {
              const isSelected = selectedSet.has(item.value);
              const rowIcon = item.icon ?? itemIcon;
              const badgeColors = item.badge
                ? softToneColors(theme, item.badgeTone ?? "muted")
                : null;
              return (
                <Pressable
                  key={item.value || "__all__"}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => {
                    onConfirm([item.value]);
                    onOpenChange(false);
                  }}
                  style={(state) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: RADIUS.sm,
                    backgroundColor: isSelected
                      ? selectedFill(theme)
                      : state.pressed
                        ? pressedFill(theme)
                        : isHovered(state)
                          ? hoverFill(theme)
                          : "transparent",
                  })}
                >
                  {rowIcon ? (
                    <Icon
                      name={rowIcon}
                      size={15}
                      color={isSelected ? theme.colors.accent : theme.colors.foregroundMuted}
                    />
                  ) : null}

                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: theme.colors.foreground,
                        fontSize: fs.base,
                        fontWeight: isSelected ? "500" : "400",
                      }}
                    >
                      {item.label}
                    </Text>
                    {item.hint ? (
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="middle"
                        style={{
                          color: theme.colors.foregroundMuted,
                          fontSize: fs.sm - 0.5,
                          fontWeight: "400",
                        }}
                      >
                        {item.hint}
                      </Text>
                    ) : null}
                  </View>

                  {item.badge && badgeColors ? (
                    <View
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: RADIUS.pill,
                        backgroundColor: badgeColors.bg,
                      }}
                    >
                      <Text
                        style={{
                          color: badgeColors.fg,
                          fontSize: fs.sm - 1,
                          fontWeight: "400",
                        }}
                      >
                        {item.badge}
                      </Text>
                    </View>
                  ) : null}

                  {isSelected ? (
                    <Icon name="Check" size={15} color={theme.colors.accent} />
                  ) : null}
                </Pressable>
              );
            })}
            {hiddenCount > 0 ? (
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: fs.sm,
                  fontWeight: "400",
                  textAlign: "center",
                  paddingTop: 6,
                }}
              >
                还有 {hiddenCount} 项，请输入关键词缩小范围
              </Text>
            ) : null}
          </View>
        )}
      </Modal.Content>
    </Modal>
  );
}

export function ErrorBanner({
  theme,
  message,
  onRetry,
  actionLabel = "重试",
}: {
  theme: Theme;
  message: string;
  onRetry?: () => void;
  actionLabel?: string;
}) {
  const fs = fontSizes(theme);
  const colors = softToneColors(theme, "bad");
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: RADIUS.md,
        backgroundColor: colors.bg,
      }}
    >
      <Icon name="TriangleAlert" size={16} color={colors.fg} />
      <Text style={{ flex: 1, color: colors.fg, fontSize: fs.sm, fontWeight: "400" }}>
        {message}
      </Text>
      {onRetry ? (
        <ActionButton theme={theme} label={actionLabel} size="sm" onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function WarningBanner({
  theme,
  message,
  actionLabel,
  onAction,
}: {
  theme: Theme;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const fs = fontSizes(theme);
  const colors = softToneColors(theme, "warn");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: RADIUS.md,
        backgroundColor: colors.bg,
      }}
    >
      <Icon name="TriangleAlert" size={16} color={colors.fg} />
      <Text style={{ flex: 1, color: colors.fg, fontSize: fs.sm, fontWeight: "400" }}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <ActionButton theme={theme} label={actionLabel} size="sm" onPress={onAction} />
      ) : null}
    </View>
  );
}

export function EmptyState({
  theme,
  icon = "Inbox",
  title,
  description,
  actionLabel,
  onAction,
}: {
  theme: Theme;
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const fs = fontSizes(theme);
  return (
    <View
      style={{
        paddingVertical: 48,
        paddingHorizontal: 24,
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: hairline(theme),
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 2,
        }}
      >
        <Icon name={icon} size={20} color={theme.colors.foregroundMuted} />
      </View>
      <Text style={{ color: theme.colors.foreground, fontSize: fs.lg, fontWeight: "500" }}>
        {title}
      </Text>
      {description ? (
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: fs.sm,
            fontWeight: "400",
            textAlign: "center",
            maxWidth: 340,
            lineHeight: fs.sm * 1.5,
          }}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <ActionButton
          theme={theme}
          label={actionLabel}
          variant="primary"
          onPress={onAction}
          style={{ marginTop: 6 }}
        />
      ) : null}
    </View>
  );
}

export function SkeletonList({ theme, rows = 7 }: { theme: Theme; rows?: number }) {
  return (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      {Array.from({ length: rows }, (_, idx) => (
        <View
          key={idx}
          style={{
            borderRadius: RADIUS.sm,
            backgroundColor: theme.colors.surface1,
            paddingHorizontal: 12,
            paddingVertical: 11,
            gap: 7,
          }}
        >
          <View
            style={{
              height: 12,
              width: idx % 2 === 0 ? "68%" : "52%",
              borderRadius: 4,
              backgroundColor: theme.colors.surface2,
            }}
          />
          <View
            style={{
              height: 9,
              width: idx % 3 === 0 ? "42%" : "30%",
              borderRadius: 4,
              backgroundColor: theme.colors.surface2,
            }}
          />
        </View>
      ))}
    </View>
  );
}
