import {
  useActionHandler,
  useActionScope,
  useRpc,
  type PluginHostProps,
} from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  statusChangeRpc,
  type ExternalTask,
  type TapdStatusField,
  type TapdStatusMember,
  type TapdStatusMenuData,
  type TapdTaskKind,
} from "../shared/tapd-contracts";
import { formatDateOffset } from "../shared/tapd-helpers";
import { errorMessage, unwrapTapdResult } from "./api";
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
} from "./design";
import {
  ActionButton,
  CheckboxIndicator,
  ErrorBanner,
  RadioIndicator,
  StatusPill,
} from "./ui-parts";

type Theme = PluginHostProps["theme"];

const MAX_INLINE_OPTIONS = 24;

function splitList(raw: string, delimiter: RegExp): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(delimiter)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function initialFieldValue(field: TapdStatusField): string {
  const value = field.defaultValue ?? "";
  if (!value) return "";
  if (field.inputKind === "date") {
    return value.slice(0, 10);
  }
  if (field.inputKind === "datetime") {
    return value.replace("T", " ").slice(0, 16);
  }
  if (field.inputKind === "select" && field.options?.length) {
    const matched = field.options.find(
      (opt) => opt.value === value || opt.label === value,
    );
    return matched ? matched.value : "";
  }
  if (field.inputKind === "multi-select" && field.options?.length) {
    const defaults = new Set(splitList(value, /[|;]/));
    return field.options
      .filter((opt) => defaults.has(opt.value) || defaults.has(opt.label))
      .map((opt) => opt.value)
      .join("|");
  }
  return value;
}

function buildInitialValues(menu: TapdStatusMenuData, statusId: string): Record<string, string> {
  const option = menu.options.find((opt) => opt.id === statusId);
  const next: Record<string, string> = {};
  for (const field of option?.fields ?? []) {
    next[field.name] = initialFieldValue(field);
  }
  return next;
}

function InlineSelectControl({
  theme,
  field,
  value,
  onChange,
}: {
  theme: Theme;
  field: TapdStatusField;
  value: string;
  onChange: (next: string) => void;
}) {
  const fs = fontSizes(theme);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const options = field.options ?? [];
  const currentLabel = options.find((opt) => opt.value === value)?.label ?? "";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  const visible = filtered.slice(0, MAX_INLINE_OPTIONS);
  const hiddenCount = filtered.length - visible.length;

  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setExpanded((prev) => !prev)}
        style={(state) => ({
          minHeight: 36,
          paddingHorizontal: 10,
          borderRadius: RADIUS.sm,
          borderWidth: 1,
          borderColor: expanded ? theme.colors.accent : hairline(theme),
          backgroundColor: state.pressed
            ? pressedFill(theme)
            : isHovered(state)
              ? hoverFill(theme)
              : theme.colors.surface2,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        })}
      >
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: currentLabel ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontSize: fs.base,
          }}
        >
          {currentLabel || `请选择${field.label}`}
        </Text>
        <Icon
          name={expanded ? "ChevronUp" : "ChevronDown"}
          size={14}
          color={theme.colors.foregroundMuted}
        />
      </Pressable>

      {expanded ? (
        <View
          style={{
            padding: 8,
            gap: 4,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface0,
          }}
        >
          {options.length > 8 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                height: 32,
                paddingHorizontal: 8,
                marginBottom: 2,
                borderRadius: RADIUS.xs,
                borderWidth: 1,
                borderColor: hairline(theme),
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="搜索选项…"
                placeholderTextColor={theme.colors.foregroundMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={{
                  flex: 1,
                  color: theme.colors.foreground,
                  fontSize: fs.sm,
                  paddingVertical: 0,
                }}
              />
            </View>
          ) : null}

          {!field.required && value ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onChange("");
                setExpanded(false);
                setQuery("");
              }}
              style={(state) => ({
                paddingHorizontal: 8,
                paddingVertical: 7,
                borderRadius: RADIUS.xs,
                backgroundColor: isHovered(state) ? hoverFill(theme) : "transparent",
              })}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
                清空选择
              </Text>
            </Pressable>
          ) : null}

          {visible.length === 0 ? (
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fs.sm,
                paddingHorizontal: 8,
                paddingVertical: 6,
              }}
            >
              没有匹配的选项
            </Text>
          ) : (
            visible.map((opt) => {
              const selected = opt.value === value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    onChange(opt.value);
                    setExpanded(false);
                    setQuery("");
                  }}
                  style={(state) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingHorizontal: 8,
                    paddingVertical: 7,
                    borderRadius: RADIUS.xs,
                    backgroundColor: selected
                      ? selectedFill(theme)
                      : state.pressed
                        ? pressedFill(theme)
                        : isHovered(state)
                          ? hoverFill(theme)
                          : "transparent",
                  })}
                >
                  <Text
                    style={{
                      flex: 1,
                      color: selected ? theme.colors.accent : theme.colors.foreground,
                      fontSize: fs.sm,
                      fontWeight: selected ? "500" : "400",
                    }}
                  >
                    {opt.label}
                  </Text>
                  {selected ? (
                    <Icon name="Check" size={14} color={theme.colors.accent} />
                  ) : null}
                </Pressable>
              );
            })
          )}
          {hiddenCount > 0 ? (
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fs.sm - 1,
                textAlign: "center",
                paddingTop: 2,
              }}
            >
              还有 {hiddenCount} 项，请输入关键词缩小范围
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function UserMultiPicker({
  theme,
  members,
  currentAccountName,
  value,
  pendingInput,
  onPendingInputChange,
  onChange,
}: {
  theme: Theme;
  members: TapdStatusMember[];
  currentAccountName?: string;
  value: string;
  pendingInput: string;
  onPendingInputChange: (next: string) => void;
  onChange: (next: string) => void;
}) {
  const fs = fontSizes(theme);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selected = useMemo(() => splitList(value, /[;,]/), [value]);
  const memberLabels = useMemo(
    () =>
      new Map(
        members.map(({ nick, name }) => [
          nick,
          name && name !== nick ? `${name} (${nick})` : nick,
        ]),
      ),
    [members],
  );

  const filtered = useMemo(() => {
    const query = pendingInput.trim().toLocaleLowerCase();
    return members.filter(
      ({ nick, name }) =>
        !query ||
        nick.toLocaleLowerCase().includes(query) ||
        name.toLocaleLowerCase().includes(query),
    );
  }, [members, pendingInput]);

  const visibleMembers = filtered.slice(0, MAX_INLINE_OPTIONS);
  const hiddenCount = filtered.length - visibleMembers.length;

  const setSelected = (next: string[]) => {
    onChange(next.join(";"));
  };

  const toggleMember = (nick: string) => {
    if (selected.includes(nick)) {
      setSelected(selected.filter((item) => item !== nick));
    } else {
      setSelected([...selected, nick]);
    }
  };

  const addFromInput = () => {
    const raw = pendingInput.trim();
    if (!raw) return;
    const lower = raw.toLocaleLowerCase();
    const exact = members.find(
      ({ nick, name }) =>
        nick.toLocaleLowerCase() === lower || name.toLocaleLowerCase() === lower,
    );
    if (exact) {
      if (!selected.includes(exact.nick)) {
        setSelected([...selected, exact.nick]);
      }
    } else {
      const additions = splitList(raw, /[;,]/);
      const merged = [...selected];
      for (const nick of additions) {
        if (!merged.includes(nick)) merged.push(nick);
      }
      setSelected(merged);
    }
    onPendingInputChange("");
  };

  const canAddSelf =
    Boolean(currentAccountName) && !selected.includes(currentAccountName!.trim());

  return (
    <View style={{ gap: 6 }}>
      {selected.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {selected.map((nick) => (
            <View
              key={nick}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingLeft: 9,
                paddingRight: 4,
                paddingVertical: 3,
                borderRadius: RADIUS.pill,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: fs.sm }}>
                {memberLabels.get(nick) ?? nick}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`移除 ${nick}`}
                onPress={() => setSelected(selected.filter((item) => item !== nick))}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 34,
            paddingHorizontal: 10,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
          <TextInput
            value={pendingInput}
            onChangeText={(text) => {
              onPendingInputChange(text);
              setDropdownOpen(true);
            }}
            onFocus={() => setDropdownOpen(true)}
            onSubmitEditing={addFromInput}
            returnKeyType="done"
            placeholder={
              members.length ? "搜索或选择成员" : "输入成员账号（多人用 ; 分隔）"
            }
            placeholderTextColor={theme.colors.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              flex: 1,
              color: theme.colors.foreground,
              fontSize: fs.sm,
              paddingVertical: 0,
            }}
          />
        </View>
        {pendingInput.trim() ? (
          <ActionButton
            theme={theme}
            label="添加"
            icon="Plus"
            variant="secondary"
            size="sm"
            onPress={addFromInput}
          />
        ) : (
          <ActionButton
            theme={theme}
            icon={dropdownOpen ? "ChevronUp" : "ChevronDown"}
            variant="ghost"
            size="sm"
            accessibilityLabel={dropdownOpen ? "收起成员列表" : "展开成员列表"}
            onPress={() => setDropdownOpen((open) => !open)}
          />
        )}
      </View>

      {canAddSelf ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelected([...selected, currentAccountName!.trim()])}
          style={(state) => ({
            alignSelf: "flex-start",
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: RADIUS.pill,
            backgroundColor: state.pressed
              ? pressedFill(theme)
              : isHovered(state)
                ? hoverFill(theme)
                : theme.colors.surface2,
          })}
        >
          <Text style={{ color: theme.colors.accent, fontSize: fs.sm - 1 }}>
            + 添加自己 ({currentAccountName})
          </Text>
        </Pressable>
      ) : null}

      {dropdownOpen ? (
        <View
          style={{
            padding: 6,
            gap: 2,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface0,
          }}
        >
          {visibleMembers.length === 0 ? (
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fs.sm,
                paddingHorizontal: 8,
                paddingVertical: 8,
              }}
            >
              {members.length
                ? "没有匹配的成员，点击「添加」或按回车可直接添加。"
                : "未获取到成员列表，可输入账号后点击「添加」。"}
            </Text>
          ) : (
            visibleMembers.map((member) => {
              const isSelected = selected.includes(member.nick);
              const label =
                member.name && member.name !== member.nick
                  ? `${member.name} (${member.nick})`
                  : member.nick;
              return (
                <Pressable
                  key={member.nick}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => {
                    toggleMember(member.nick);
                    onPendingInputChange("");
                  }}
                  style={(state) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingHorizontal: 8,
                    paddingVertical: 7,
                    borderRadius: RADIUS.xs,
                    backgroundColor: isSelected
                      ? selectedFill(theme)
                      : state.pressed
                        ? pressedFill(theme)
                        : isHovered(state)
                          ? hoverFill(theme)
                          : "transparent",
                  })}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      color: isSelected ? theme.colors.accent : theme.colors.foreground,
                      fontSize: fs.sm,
                      fontWeight: isSelected ? "500" : "400",
                    }}
                  >
                    {label}
                  </Text>
                  {isSelected ? (
                    <Icon name="Check" size={14} color={theme.colors.accent} />
                  ) : null}
                </Pressable>
              );
            })
          )}
          {hiddenCount > 0 ? (
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fs.sm - 1,
                textAlign: "center",
                paddingTop: 2,
              }}
            >
              还有 {hiddenCount} 位成员，请输入关键词缩小范围
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function StatusFieldControl({
  theme,
  field,
  members,
  currentAccountName,
  value,
  pendingUserInput,
  onPendingUserInputChange,
  onChange,
}: {
  theme: Theme;
  field: TapdStatusField;
  members: TapdStatusMember[];
  currentAccountName?: string;
  value: string;
  pendingUserInput: string;
  onPendingUserInputChange: (next: string) => void;
  onChange: (next: string) => void;
}) {
  const fs = fontSizes(theme);
  const accentColors = softToneColors(theme, "accent");

  const labelRow = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm, fontWeight: "500" }}>
        {field.label}
      </Text>
      {field.required ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: fs.sm }}>*</Text>
      ) : null}
    </View>
  );

  if (field.inputKind === "user") {
    return (
      <View style={{ gap: 6 }}>
        {labelRow}
        <UserMultiPicker
          theme={theme}
          members={members}
          currentAccountName={currentAccountName}
          value={value}
          pendingInput={pendingUserInput}
          onPendingInputChange={onPendingUserInputChange}
          onChange={onChange}
        />
      </View>
    );
  }

  if (field.inputKind === "select" && field.options?.length) {
    return (
      <View style={{ gap: 6 }}>
        {labelRow}
        <InlineSelectControl theme={theme} field={field} value={value} onChange={onChange} />
      </View>
    );
  }

  if (field.inputKind === "multi-select" && field.options?.length) {
    const checkedSet = new Set(splitList(value, /[|;]/));
    const toggle = (optValue: string) => {
      const next = new Set(checkedSet);
      if (next.has(optValue)) next.delete(optValue);
      else next.add(optValue);
      onChange([...next].join("|"));
    };
    return (
      <View style={{ gap: 6 }}>
        {labelRow}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {field.options.map((opt) => {
            const active = checkedSet.has(opt.value);
            return (
              <Pressable
                key={opt.value}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                onPress={() => toggle(opt.value)}
                style={(state) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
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
                <CheckboxIndicator theme={theme} checked={active} />
                <Text
                  style={{
                    color: active ? accentColors.fg : theme.colors.foreground,
                    fontSize: fs.sm,
                    fontWeight: active ? "500" : "400",
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (field.inputKind === "textarea") {
    return (
      <View style={{ gap: 6 }}>
        {labelRow}
        <TextInput
          value={value}
          onChangeText={onChange}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          maxLength={20000}
          placeholder={field.isComment ? "输入流转说明…" : `输入${field.label}…`}
          placeholderTextColor={theme.colors.foregroundMuted}
          style={{
            minHeight: 80,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface2,
            color: theme.colors.foreground,
            fontSize: fs.base,
          }}
        />
      </View>
    );
  }

  const isDate = field.inputKind === "date" || field.inputKind === "datetime";
  const applyDateOffset = (offsetDays: number) => {
    const day = formatDateOffset(offsetDays);
    onChange(field.inputKind === "datetime" ? `${day} 18:00` : day);
  };

  return (
    <View style={{ gap: 6 }}>
      {labelRow}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={
          field.inputKind === "date"
            ? "YYYY-MM-DD"
            : field.inputKind === "datetime"
              ? "YYYY-MM-DD HH:mm"
              : `输入${field.label}`
        }
        placeholderTextColor={theme.colors.foregroundMuted}
        keyboardType={field.inputKind === "number" ? "decimal-pad" : "default"}
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          height: 34,
          paddingHorizontal: 10,
          borderRadius: RADIUS.sm,
          borderWidth: 1,
          borderColor: borderAccent(theme),
          backgroundColor: theme.colors.surface2,
          color: theme.colors.foreground,
          fontSize: fs.base,
        }}
      />
      {isDate ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {(
            [
              ["今天", 0],
              ["明天", 1],
              ["+3天", 3],
              ["+7天", 7],
            ] as const
          ).map(([label, offset]) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => applyDateOffset(offset)}
              style={(state) => ({
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: RADIUS.pill,
                backgroundColor: state.pressed
                  ? pressedFill(theme)
                  : isHovered(state)
                    ? hoverFill(theme)
                    : theme.colors.surface2,
              })}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
                {label}
              </Text>
            </Pressable>
          ))}
          {value ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onChange("")}
              style={(state) => ({
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: RADIUS.pill,
                backgroundColor: isHovered(state) ? hoverFill(theme) : "transparent",
              })}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 1 }}>
                清空
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function StatusTransitionModal({
  theme,
  open,
  onOpenChange,
  projectId,
  kind,
  id,
  menu,
  currentAccountName,
  onUpdated,
}: {
  theme: Theme;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  kind: TapdTaskKind;
  id: string;
  menu: TapdStatusMenuData | null;
  currentAccountName?: string;
  onUpdated: (updated: ExternalTask, hasComment: boolean) => void;
}) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const changeStatus = useRpc(statusChangeRpc);
  const accentColors = softToneColors(theme, "accent");

  const [selectedStatus, setSelectedStatus] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [pendingUserInputs, setPendingUserInputs] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);

  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setSelectedStatus("");
      setFieldValues({});
      setPendingUserInputs({});
      setValidationError(null);
    }
  }

  const pickerScope = useActionScope("tapd-status-picker", { active: open });
  useActionHandler(
    "detail.back",
    () => {
      onOpenChange(false);
    },
    { scope: pickerScope },
  );

  const selectedOption = useMemo(
    () => menu?.options.find((opt) => opt.id === selectedStatus) ?? null,
    [menu, selectedStatus],
  );

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!menu || !selectedOption) {
        throw new Error("请选择目标状态。");
      }
      const extraFields: Record<string, string> = {};
      let comment: string | undefined;

      for (const field of selectedOption.fields) {
        let value = "";
        if (field.inputKind === "user") {
          const base = fieldValues[field.name] ?? "";
          const pending = pendingUserInputs[field.name] ?? "";
          value = splitList(`${base};${pending}`, /[;,]/).join(";");
        } else {
          value = (fieldValues[field.name] ?? "").trim();
          if (field.inputKind === "datetime" && value) {
            const normalized = value.replace("T", " ");
            value = normalized.length === 16 ? `${normalized}:00` : normalized.slice(0, 19);
          }
        }
        if (field.required && !value) {
          throw new Error(`请填写必填项：${field.label}。`);
        }
        if (field.isComment) {
          if (value) comment = value;
        } else if (value) {
          extraFields[field.name] = value;
        }
      }

      return {
        updated: unwrapTapdResult(
          await changeStatus({
            projectId,
            kind,
            id,
            expectedStatus: menu.current,
            status: selectedOption.id,
            ...(Object.keys(extraFields).length ? { fields: extraFields } : {}),
            ...(comment ? { comment } : {}),
          }),
        ),
        hasComment: Boolean(comment),
      };
    },
    onSuccess: ({ updated, hasComment }) => {
      setValidationError(null);
      toast.show("状态已更新", { variant: "success" });
      onOpenChange(false);
      onUpdated(updated, hasComment);
    },
    onError: (error) => {
      setValidationError(errorMessage(error));
    },
  });

  if (!menu) return null;

  const handleSelectOption = (optionId: string) => {
    if (optionId === selectedStatus) return;
    setSelectedStatus(optionId);
    setFieldValues(buildInitialValues(menu, optionId));
    setPendingUserInputs({});
    setValidationError(null);
  };

  return (
    <Modal title="流转状态" open={open} onOpenChange={onOpenChange}>
      <Modal.Content style={{ backgroundColor: theme.colors.surface1 }}>
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: RADIUS.sm,
              backgroundColor: theme.colors.surface2,
              opacity: 0.85,
            }}
          >
            <RadioIndicator theme={theme} selected color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foreground, fontSize: fs.base, fontWeight: "500" }}>
              {menu.currentLabel}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 0.5 }}>
              当前
            </Text>
          </View>

          {menu.options.map((opt) => {
            const isSelected = selectedStatus === opt.id;
            const requiredCount = opt.fields.filter((f) => f.required).length;
            const totalCount = opt.fields.length;
            return (
              <Pressable
                key={opt.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                onPress={() => handleSelectOption(opt.id)}
                style={(state) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: RADIUS.sm,
                  backgroundColor: isSelected
                    ? accentColors.bg
                    : state.pressed
                      ? pressedFill(theme)
                      : isHovered(state)
                        ? hoverFill(theme)
                        : theme.colors.surface0,
                })}
              >
                <RadioIndicator theme={theme} selected={isSelected} />
                <Text
                  style={{
                    flex: 1,
                    color: isSelected ? accentColors.fg : theme.colors.foreground,
                    fontSize: fs.base,
                    fontWeight: isSelected ? "500" : "400",
                  }}
                >
                  {opt.label}
                </Text>
                {totalCount > 0 ? (
                  <StatusPill
                    theme={theme}
                    label={requiredCount > 0 ? `需填 ${requiredCount} 项` : `可填 ${totalCount} 项`}
                    tone={requiredCount > 0 ? "warn" : "muted"}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {selectedOption && selectedOption.fields.length > 0 ? (
          <View
            style={{
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: hairline(theme),
              gap: 12,
            }}
          >
            {selectedOption.fields.map((field) => (
              <StatusFieldControl
                key={field.name}
                theme={theme}
                field={field}
                members={menu.members}
                currentAccountName={currentAccountName}
                value={fieldValues[field.name] ?? ""}
                pendingUserInput={pendingUserInputs[field.name] ?? ""}
                onPendingUserInputChange={(next) =>
                  setPendingUserInputs((prev) => ({ ...prev, [field.name]: next }))
                }
                onChange={(next) => {
                  setFieldValues((prev) => ({ ...prev, [field.name]: next }));
                  setValidationError(null);
                }}
              />
            ))}
          </View>
        ) : null}

        {validationError ? <ErrorBanner theme={theme} message={validationError} /> : null}

        <View
          style={{
            flexDirection: "row",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 8,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: hairline(theme),
          }}
        >
          <ActionButton
            theme={theme}
            label="取消"
            variant="ghost"
            size="sm"
            disabled={submitMutation.isPending}
            onPress={() => onOpenChange(false)}
          />
          <ActionButton
            theme={theme}
            label="确认流转"
            variant="primary"
            size="sm"
            disabled={!selectedStatus}
            loading={submitMutation.isPending}
            onPress={() => submitMutation.mutate()}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}
