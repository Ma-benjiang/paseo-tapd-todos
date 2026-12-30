import {
  useRpc,
  type PluginHostProps,
  type PluginSurfaceProps,
} from "@getpaseo/plugin/client";
import {
  ExternalLink,
  Icon,
  Modal,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  TextInput,
  useToast,
  type SettingsInputHandle,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  connectRpc,
  connectionRpc,
  disconnectRpc,
  verifyConnectionRpc,
  type TapdAccount,
} from "../shared/tapd-contracts";
import { TAPD_TOKEN_URL } from "../shared/tapd-helpers";
import { errorMessage, tapdKeys, unwrapTapdResult } from "./api";
import { borderAccent, fontSizes, hairline, RADIUS } from "./design";
import { TAPD_ICON } from "./icons";
import { ActionButton, ErrorBanner, InitialAvatar, StatusPill } from "./ui-parts";

type Theme = PluginHostProps["theme"];

export function ConnectionPanel({
  theme,
  host,
  layout,
  onConnected,
}: {
  theme: Theme;
  host: PluginHostProps["host"];
  layout: PluginHostProps["layout"];
  onConnected: (account: TapdAccount) => void;
}) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const queryClient = useQueryClient();
  const connect = useRpc(connectRpc);
  const [token, setToken] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const connectMutation = useMutation({
    mutationFn: async () => {
      const value = token.trim();
      if (!value) {
        throw new Error("请输入 TAPD 个人访问令牌。");
      }
      return unwrapTapdResult(await connect({ token: value }));
    },
    onSuccess: async (nextAccount) => {
      setToken("");
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: tapdKeys.host(host.id) });
      toast.show(`已连接 TAPD 账号 ${nextAccount.name}`, { variant: "success" });
      onConnected(nextAccount);
    },
    onError: (error) => {
      setFormError(errorMessage(error));
    },
  });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        alignItems: "center",
        padding: layout.compact ? 16 : 24,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View
        style={{
          width: "100%",
          maxWidth: 460,
          backgroundColor: theme.colors.surface1,
          borderRadius: RADIUS.lg + 2,
          borderWidth: 1,
          borderColor: hairline(theme),
          padding: layout.compact ? 20 : 26,
          gap: 16,
        }}
      >
        <View style={{ alignItems: "flex-start", gap: 12 }}>
          <Icon icon={TAPD_ICON} size={44} />
          <View style={{ gap: 6 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: fs.xl, fontWeight: "500" }}>
              连接 TAPD 待办
            </Text>
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fs.sm,
                lineHeight: fs.sm * 1.55,
              }}
            >
              为宿主机「{host.label}」配置个人访问令牌，即可跨项目浏览我的待办、查看详情并流转状态。
            </Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: theme.colors.surface2,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: hairline(theme),
            padding: 12,
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: fs.sm, fontWeight: "500" }}>
              个人访问令牌
            </Text>
            <ExternalLink href={TAPD_TOKEN_URL}>
              <Text
                style={{
                  color: theme.colors.accent,
                  fontSize: fs.sm - 0.5,
                  textDecorationLine: "underline",
                }}
              >
                获取令牌 ↗
              </Text>
            </ExternalLink>
          </View>
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: fs.sm - 0.5,
              lineHeight: fs.sm * 1.45,
            }}
          >
            登录 TAPD 后在「我的设置 → 个人访问令牌」创建。令牌仅显示一次，请粘贴到下方。
          </Text>
          <TextInput
            value={token}
            onChangeText={(value) => {
              setToken(value);
              if (formError) setFormError(null);
            }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={2048}
            placeholder="粘贴个人访问令牌"
            placeholderTextColor={theme.colors.foregroundMuted}
            returnKeyType="done"
            onSubmitEditing={() => connectMutation.mutate()}
            style={{
              height: 36,
              paddingHorizontal: 10,
              borderRadius: RADIUS.sm,
              borderWidth: 1,
              borderColor: borderAccent(theme),
              backgroundColor: theme.colors.surface0,
              color: theme.colors.foreground,
              fontSize: fs.base,
            }}
          />
          <Text
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: fs.sm - 1,
              lineHeight: fs.sm * 1.4,
            }}
          >
            仅保存在当前宿主机插件数据目录（权限 0600），不会回传给前端或写入日志。
          </Text>
        </View>

        {formError ? <ErrorBanner theme={theme} message={formError} /> : null}

        <ActionButton
          theme={theme}
          label={connectMutation.isPending ? "验证中…" : "验证并保存"}
          icon="KeyRound"
          variant="primary"
          loading={connectMutation.isPending}
          onPress={() => connectMutation.mutate()}
        />
      </View>
    </ScrollView>
  );
}

export function AccountModal({
  theme,
  host,
  account,
  open,
  onOpenChange,
  onChanged,
  onDisconnected,
}: {
  theme: Theme;
  host: PluginHostProps["host"];
  account: TapdAccount;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
  onDisconnected: () => void;
}) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const queryClient = useQueryClient();
  const verifyConnection = useRpc(verifyConnectionRpc);
  const connect = useRpc(connectRpc);
  const disconnect = useRpc(disconnectRpc);

  const [replacing, setReplacing] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifiedInfo, setVerifiedInfo] = useState<string | null>(null);

  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setReplacing(false);
      setToken("");
      setError(null);
      setVerifiedInfo(null);
    }
  }

  const verifyMutation = useMutation({
    mutationFn: async () => unwrapTapdResult(await verifyConnection({})),
    onSuccess: (info) => {
      setError(null);
      const message = `已验证，可访问 ${info.projectCount} 个项目`;
      setVerifiedInfo(message);
      toast.show(message, { variant: "success" });
    },
    onError: (err) => {
      const msg = errorMessage(err);
      setError(msg);
      setVerifiedInfo(null);
    },
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const value = token.trim();
      if (!value) throw new Error("请输入新的 TAPD 个人访问令牌。");
      return unwrapTapdResult(await connect({ token: value }));
    },
    onSuccess: async (nextAccount) => {
      setToken("");
      setReplacing(false);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: tapdKeys.host(host.id) });
      toast.show(`已切换账号 ${nextAccount.name}`, { variant: "success" });
      onChanged();
      onOpenChange(false);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => disconnect({}),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: tapdKeys.host(host.id) });
      toast.show("已断开 TAPD 连接", { variant: "info" });
      onOpenChange(false);
      onDisconnected();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <Modal title="TAPD 账号" open={open} onOpenChange={onOpenChange}>
      <Modal.Content style={{ backgroundColor: theme.colors.surface1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 12,
            borderRadius: RADIUS.md,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <InitialAvatar theme={theme} name={account.name} size={36} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              numberOfLines={1}
              style={{ color: theme.colors.foreground, fontSize: fs.base, fontWeight: "500" }}
            >
              {account.name}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm - 0.5 }}
            >
              ID: {account.id} · {host.label}
            </Text>
          </View>
          <StatusPill theme={theme} label="已连接" tone="good" />
        </View>

        {verifiedInfo ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="Check" size={14} color={theme.colors.statusSuccess} />
            <Text style={{ color: theme.colors.statusSuccess, fontSize: fs.sm }}>
              {verifiedInfo}
            </Text>
          </View>
        ) : null}

        {replacing ? (
          <View
            style={{
              padding: 12,
              gap: 10,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: hairline(theme),
              backgroundColor: theme.colors.surface0,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ color: theme.colors.foreground, fontSize: fs.sm, fontWeight: "500" }}>
                更换个人访问令牌
              </Text>
              <ExternalLink href={TAPD_TOKEN_URL}>
                <Text
                  style={{
                    color: theme.colors.accent,
                    fontSize: fs.sm - 0.5,
                    textDecorationLine: "underline",
                  }}
                >
                  获取令牌 ↗
                </Text>
              </ExternalLink>
            </View>
            <TextInput
              value={token}
              onChangeText={(value) => {
                setToken(value);
                if (error) setError(null);
              }}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={2048}
              placeholder="粘贴新的个人访问令牌"
              placeholderTextColor={theme.colors.foregroundMuted}
              returnKeyType="done"
              onSubmitEditing={() => connectMutation.mutate()}
              style={{
                height: 34,
                paddingHorizontal: 10,
                borderRadius: RADIUS.sm,
                borderWidth: 1,
                borderColor: borderAccent(theme),
                backgroundColor: theme.colors.surface1,
                color: theme.colors.foreground,
                fontSize: fs.base,
              }}
            />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
              <ActionButton
                theme={theme}
                label="取消"
                variant="ghost"
                size="sm"
                onPress={() => {
                  setReplacing(false);
                  setToken("");
                }}
              />
              <ActionButton
                theme={theme}
                label="验证并保存"
                variant="primary"
                size="sm"
                loading={connectMutation.isPending}
                onPress={() => connectMutation.mutate()}
              />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <ActionButton
              theme={theme}
              label="验证连接"
              icon="RefreshCw"
              variant="outline"
              size="sm"
              loading={verifyMutation.isPending}
              onPress={() => verifyMutation.mutate()}
            />
            <ActionButton
              theme={theme}
              label="更换令牌"
              icon="KeyRound"
              variant="outline"
              size="sm"
              onPress={() => setReplacing(true)}
            />
          </View>
        )}

        {error ? <ErrorBanner theme={theme} message={error} /> : null}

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
            label="断开连接"
            icon="LogOut"
            variant="ghost"
            size="sm"
            loading={disconnectMutation.isPending}
            disabled={connectMutation.isPending}
            onPress={() => disconnectMutation.mutate()}
          />
          <ActionButton
            theme={theme}
            label="关闭"
            variant="secondary"
            size="sm"
            onPress={() => onOpenChange(false)}
          />
        </View>
      </Modal.Content>
    </Modal>
  );
}

export function TapdSettingsScreen({ theme, host, layout }: PluginSurfaceProps) {
  const fs = fontSizes(theme);
  const toast = useToast();
  const queryClient = useQueryClient();
  const fetchConnection = useRpc(connectionRpc);
  const verifyConnection = useRpc(verifyConnectionRpc);
  const connect = useRpc(connectRpc);
  const disconnect = useRpc(disconnectRpc);
  const inputRef = useRef<SettingsInputHandle>(null);
  const [draftToken, setDraftToken] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [verifiedSummary, setVerifiedSummary] = useState<string | null>(null);

  const connectionQuery = useQuery({
    queryKey: tapdKeys.connection(host.id),
    queryFn: () => fetchConnection({}),
  });

  const account = connectionQuery.data?.account ?? null;

  const verifyMutation = useMutation({
    mutationFn: async () => unwrapTapdResult(await verifyConnection({})),
    onSuccess: (info) => {
      const msg = `已验证，可访问 ${info.projectCount} 个项目`;
      setVerifiedSummary(msg);
      toast.show(msg, { variant: "success" });
    },
    onError: (err) => {
      const msg = errorMessage(err);
      setVerifiedSummary(null);
      toast.error(msg);
    },
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const value = (inputRef.current?.getText() ?? draftToken).trim();
      if (!value) {
        throw new Error("请输入 TAPD 个人访问令牌。");
      }
      return unwrapTapdResult(await connect({ token: value }));
    },
    onSuccess: async (nextAccount) => {
      inputRef.current?.replaceText("");
      setDraftToken("");
      setSaveError(null);
      setVerifiedSummary(null);
      await queryClient.invalidateQueries({ queryKey: tapdKeys.host(host.id) });
      toast.show(`已连接 TAPD 账号 ${nextAccount.name}`, { variant: "success" });
    },
    onError: (error) => {
      const msg = errorMessage(error);
      setSaveError(msg);
      toast.error(msg);
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => disconnect({}),
    onSuccess: async () => {
      inputRef.current?.replaceText("");
      setDraftToken("");
      setSaveError(null);
      setVerifiedSummary(null);
      await queryClient.invalidateQueries({ queryKey: tapdKeys.host(host.id) });
      toast.show("已断开 TAPD 连接。", { variant: "info" });
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{
        padding: layout.compact ? 16 : 24,
        gap: 20,
        maxWidth: 720,
        width: "100%",
      }}
      keyboardShouldPersistTaps="handled"
    >
      <SettingsSection title="TAPD 连接状态">
        <SettingsCard>
          {connectionQuery.isLoading ? (
            <SettingsRow label="连接状态" hint="正在检查当前宿主机凭据…" />
          ) : account ? (
            <SettingsRow
              label="当前账号"
              hint={`${account.name}（ID: ${account.id} · 宿主机：${host.label}）`}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="Check" size={14} color={theme.colors.statusSuccess} />
                <Text
                  style={{
                    color: theme.colors.statusSuccess,
                    fontSize: fs.sm,
                    fontWeight: "500",
                  }}
                >
                  已连接
                </Text>
              </View>
            </SettingsRow>
          ) : (
            <SettingsRow
              label="尚未连接"
              hint={`请为宿主机「${host.label}」配置 TAPD 个人访问令牌。`}
            >
              <Text
                style={{
                  color: theme.colors.statusWarning,
                  fontSize: fs.sm,
                  fontWeight: "500",
                }}
              >
                未连接
              </Text>
            </SettingsRow>
          )}
          {account ? (
            <>
              <SettingsAction
                label="验证连接"
                hint={verifiedSummary ?? "校验当前令牌有效性并统计可访问项目数。"}
                actionLabel={verifyMutation.isPending ? "验证中…" : "验证"}
                disabled={verifyMutation.isPending || disconnectMutation.isPending}
                onPress={() => verifyMutation.mutate()}
              />
              <SettingsAction
                label="断开连接"
                hint="移除宿主机上保存的令牌并清空待办与元数据缓存。"
                actionLabel={disconnectMutation.isPending ? "断开中…" : "断开"}
                disabled={disconnectMutation.isPending || connectMutation.isPending}
                onPress={() => disconnectMutation.mutate()}
              />
            </>
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={account ? "更换个人访问令牌" : "配置个人访问令牌"}>
        <SettingsCard>
          <SettingsRow
            label="获取令牌"
            hint="登录 TAPD 后，在「我的设置 → 个人访问令牌」创建令牌。令牌只显示一次。"
          >
            <ExternalLink href={TAPD_TOKEN_URL}>
              <Text
                style={{
                  color: theme.colors.accent,
                  fontSize: fs.sm,
                  textDecorationLine: "underline",
                }}
              >
                打开 TAPD ↗
              </Text>
            </ExternalLink>
          </SettingsRow>
          <SettingsInput
            ref={inputRef}
            label="个人访问令牌"
            placeholder={account ? "粘贴新的个人访问令牌" : "粘贴个人访问令牌"}
            secureTextEntry
            onChangeText={(text) => {
              setDraftToken(text);
              setSaveError(null);
            }}
            error={saveError}
          />
          <SettingsAction
            label="验证并保存"
            hint="通过 TAPD users/info 接口验证后，以 0600 权限原子写入宿主机插件数据目录。"
            actionLabel={connectMutation.isPending ? "验证中…" : "保存"}
            disabled={connectMutation.isPending || disconnectMutation.isPending}
            onPress={() => connectMutation.mutate()}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="隐私与权限说明">
        <SettingsCard>
          <SettingsRow
            label="数据范围"
            hint="仅保留「我的待办」跨项目浏览、工单详情查看、状态流转（含动态必填字段和流转评论）、只读关联任务与只读评论。不提供新建工单、编辑工单、独立发表评论或启动工作区功能。"
          />
          <SettingsRow
            label="安全存储"
            hint="个人访问令牌仅存在于宿主机 plugin-data 目录中（tapd-connection.json，0600 权限），所有 TAPD API 请求均在宿主机完成，不跟随重定向，且图片下载不携带令牌。"
          />
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
