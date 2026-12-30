import {
  openExternalUrl,
  useRpc,
  type PluginHostProps,
} from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  View,
  type TextStyle,
} from "react-native";
import {
  parseRichHtml,
  type RichBlock,
  type RichInline,
  type RichTableCell,
} from "../shared/rich-html";
import { imagePreviewChunkRpc, imagePreviewRpc } from "../shared/tapd-contracts";
import { imagePreviewQueue, tapdKeys, unwrapTapdResult } from "./api";
import { fontSizes, hairline, hoverFill, isHovered, pressedFill, RADIUS } from "./design";
import { ActionButton } from "./ui-parts";

type Theme = PluginHostProps["theme"];

function TapdImagePreview({
  theme,
  hostId,
  projectId,
  alt,
  href,
  tapdImageUrl,
  embeddedDataUri,
}: {
  theme: Theme;
  hostId: string;
  projectId: string;
  alt: string;
  href?: string;
  tapdImageUrl?: string;
  embeddedDataUri?: string;
}) {
  const fs = fontSizes(theme);
  const fetchImage = useRpc(imagePreviewRpc);
  const fetchChunk = useRpc(imagePreviewChunkRpc);
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const imageQuery = useQuery({
    queryKey: tapdKeys.image(hostId, projectId, tapdImageUrl ?? ""),
    enabled: !embeddedDataUri && Boolean(tapdImageUrl && projectId),
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: false,
    queryFn: () =>
      imagePreviewQueue(async () => {
        if (!tapdImageUrl) {
          throw new Error("缺少图片地址");
        }
        let chunk = unwrapTapdResult(
          await fetchImage({ projectId, imagePath: tapdImageUrl }),
        );
        const { mime } = chunk;
        const parts = [chunk.base64];
        while (chunk.next) {
          chunk = unwrapTapdResult(await fetchChunk(chunk.next));
          parts.push(chunk.base64);
        }
        return `data:${mime};base64,${parts.join("")}`;
      }),
  });

  const dataUri = embeddedDataUri ?? imageQuery.data ?? null;

  if (!dataUri) {
    const label = alt || "查看图片";
    return (
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          marginVertical: 4,
        }}
      >
        <Pressable
          disabled={!href}
          accessibilityRole={href ? "link" : "text"}
          onPress={href ? () => void openExternalUrl(href) : undefined}
          style={(state) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor:
              href && state.pressed
                ? pressedFill(theme)
                : href && isHovered(state)
                  ? hoverFill(theme)
                  : theme.colors.surface1,
          })}
        >
          {imageQuery.isLoading ? (
            <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
          ) : (
            <Icon name="Image" size={14} color={theme.colors.foregroundMuted} />
          )}
          <Text
            numberOfLines={1}
            style={{
              color: href ? theme.colors.accent : theme.colors.foregroundMuted,
              fontSize: fs.sm,
              textDecorationLine: href ? "underline" : "none",
              maxWidth: 260,
            }}
          >
            {label}
          </Text>
        </Pressable>
        {imageQuery.isError && tapdImageUrl ? (
          <ActionButton
            theme={theme}
            label="重试"
            icon="RefreshCw"
            variant="ghost"
            size="sm"
            onPress={() => void imageQuery.refetch()}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ marginVertical: 4, alignSelf: "stretch" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`预览图片：${alt || "TAPD 图片"}`}
        onPress={() => setLightboxOpen(true)}
        style={{
          borderRadius: RADIUS.sm,
          borderWidth: 1,
          borderColor: hairline(theme),
          backgroundColor: theme.colors.surface1,
          overflow: "hidden",
          maxWidth: "100%",
        }}
      >
        <Image
          source={{ uri: dataUri }}
          accessibilityLabel={alt || "TAPD 图片"}
          resizeMode="contain"
          onLoad={(event) => {
            const width = event.nativeEvent.source?.width;
            const height = event.nativeEvent.source?.height;
            if (width && height && height > 0) {
              setAspectRatio(Math.max(0.4, Math.min(4, width / height)));
            }
          }}
          style={{
            width: "100%",
            aspectRatio,
            maxHeight: 360,
          }}
        />
      </Pressable>

      <Modal
        title={alt || "图片预览"}
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
      >
        <Modal.Content
          scrollable={false}
          style={{ backgroundColor: theme.colors.surface0 }}
          contentContainerStyle={{ padding: 12, gap: 12 }}
        >
          <View style={{ flex: 1, minHeight: 0, justifyContent: "center" }}>
            <Image
              source={{ uri: dataUri }}
              accessibilityLabel={alt || "TAPD 图片"}
              resizeMode="contain"
              style={{ width: "100%", height: "100%", minHeight: 240 }}
            />
          </View>
          {href ? (
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <ActionButton
                theme={theme}
                label="在 TAPD 打开"
                icon="ExternalLink"
                variant="outline"
                size="sm"
                onPress={() => void openExternalUrl(href)}
              />
            </View>
          ) : null}
        </Modal.Content>
      </Modal>
    </View>
  );
}

type InlineSegment =
  | { type: "text-run"; items: Exclude<RichInline, { type: "image" }>[] }
  | { type: "image"; item: Extract<RichInline, { type: "image" }> };

function splitInlinesAroundImages(inlines: RichInline[]): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let run: Exclude<RichInline, { type: "image" }>[] = [];

  const flush = () => {
    if (run.length > 0) {
      segments.push({ type: "text-run", items: run });
      run = [];
    }
  };

  for (const item of inlines) {
    if (item.type === "image") {
      flush();
      segments.push({ type: "image", item });
    } else {
      run.push(item);
    }
  }
  flush();
  return segments;
}

function InlineTextRun({
  theme,
  items,
  baseStyle,
}: {
  theme: Theme;
  items: Exclude<RichInline, { type: "image" }>[];
  baseStyle: TextStyle;
}) {
  const fs = fontSizes(theme);
  return (
    <Text selectable style={baseStyle}>
      {items.map((item, idx) => {
        if (item.type === "break") {
          return "\n";
        }
        const style: TextStyle = {};
        if (item.style.bold) style.fontWeight = "500";
        if (item.style.italic) style.fontStyle = "italic";
        if (item.style.underline && item.style.strike) {
          style.textDecorationLine = "underline line-through";
        } else if (item.style.underline) {
          style.textDecorationLine = "underline";
        } else if (item.style.strike) {
          style.textDecorationLine = "line-through";
        }
        if (item.style.code) {
          style.fontFamily = "monospace";
          style.fontSize = fs.code;
          style.backgroundColor = theme.colors.surface2;
        }
        if (item.style.href) {
          const href = item.style.href;
          style.color = theme.colors.accent;
          style.textDecorationLine = "underline";
          return (
            <Text
              key={idx}
              accessibilityRole="link"
              onPress={() => void openExternalUrl(href)}
              style={style}
            >
              {item.text}
            </Text>
          );
        }
        return (
          <Text key={idx} style={style}>
            {item.text}
          </Text>
        );
      })}
    </Text>
  );
}

function InlineFlow({
  theme,
  hostId,
  projectId,
  inlines,
  baseStyle,
}: {
  theme: Theme;
  hostId: string;
  projectId: string;
  inlines: RichInline[];
  baseStyle: TextStyle;
}) {
  const segments = splitInlinesAroundImages(inlines);
  if (segments.length === 1 && segments[0].type === "text-run") {
    return <InlineTextRun theme={theme} items={segments[0].items} baseStyle={baseStyle} />;
  }
  return (
    <View style={{ gap: 4 }}>
      {segments.map((segment, idx) =>
        segment.type === "image" ? (
          <TapdImagePreview
            key={idx}
            theme={theme}
            hostId={hostId}
            projectId={projectId}
            alt={segment.item.alt}
            href={segment.item.href}
            tapdImageUrl={segment.item.tapdImageUrl}
            embeddedDataUri={segment.item.embeddedDataUri}
          />
        ) : (
          <InlineTextRun key={idx} theme={theme} items={segment.items} baseStyle={baseStyle} />
        ),
      )}
    </View>
  );
}

function TableBlock({
  theme,
  hostId,
  projectId,
  rows,
}: {
  theme: Theme;
  hostId: string;
  projectId: string;
  rows: RichTableCell[][];
}) {
  const fs = fontSizes(theme);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator
      style={{
        borderRadius: RADIUS.sm,
        borderWidth: 1,
        borderColor: hairline(theme),
      }}
    >
      <View>
        {rows.map((row, rowIdx) => (
          <View
            key={rowIdx}
            style={{
              flexDirection: "row",
              borderBottomWidth: rowIdx < rows.length - 1 ? 1 : 0,
              borderBottomColor: hairline(theme),
            }}
          >
            {row.map((cell, cellIdx) => (
              <View
                key={cellIdx}
                style={{
                  minWidth: 96 * Math.min(cell.colspan ?? 1, 4),
                  minHeight: 28,
                  maxWidth: 320,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRightWidth: cellIdx < row.length - 1 ? 1 : 0,
                  borderRightColor: hairline(theme),
                  backgroundColor: cell.header
                    ? theme.colors.surface2
                    : theme.colors.surface0,
                  justifyContent: "flex-start",
                }}
              >
                <InlineFlow
                  theme={theme}
                  hostId={hostId}
                  projectId={projectId}
                  inlines={cell.inlines}
                  baseStyle={{
                    color: theme.colors.foreground,
                    fontSize: fs.sm,
                    fontWeight: cell.header ? "500" : "400",
                    lineHeight: fs.sm * 1.45,
                  }}
                />
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function RichBlockView({
  theme,
  hostId,
  projectId,
  block,
}: {
  theme: Theme;
  hostId: string;
  projectId: string;
  block: RichBlock;
}) {
  const fs = fontSizes(theme);
  const bodyStyle: TextStyle = {
    color: theme.colors.foreground,
    fontSize: fs.content,
    lineHeight: fs.content * 1.55,
  };

  switch (block.type) {
    case "divider":
      return (
        <View
          style={{
            height: 1,
            backgroundColor: hairline(theme),
            marginVertical: 4,
          }}
        />
      );
    case "image":
      return (
        <TapdImagePreview
          theme={theme}
          hostId={hostId}
          projectId={projectId}
          alt={block.alt}
          href={block.href}
          tapdImageUrl={block.tapdImageUrl}
          embeddedDataUri={block.embeddedDataUri}
        />
      );
    case "heading":
      return (
        <InlineFlow
          theme={theme}
          hostId={hostId}
          projectId={projectId}
          inlines={block.inlines}
          baseStyle={{
            color: theme.colors.foreground,
            fontSize: block.level <= 3 ? fs.lg : fs.content,
            fontWeight: "500",
            lineHeight: (block.level <= 3 ? fs.lg : fs.content) * 1.4,
          }}
        />
      );
    case "paragraph":
      return (
        <InlineFlow
          theme={theme}
          hostId={hostId}
          projectId={projectId}
          inlines={block.inlines}
          baseStyle={bodyStyle}
        />
      );
    case "code":
      return (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          style={{
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: hairline(theme),
            backgroundColor: theme.colors.surface2,
          }}
          contentContainerStyle={{ padding: 10 }}
        >
          <Text
            selectable
            style={{
              color: theme.colors.foreground,
              fontSize: fs.code,
              lineHeight: fs.code * 1.5,
              fontFamily: "monospace",
            }}
          >
            {block.text}
          </Text>
        </ScrollView>
      );
    case "blockquote":
      return (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: theme.colors.border,
            paddingLeft: 10,
            gap: 6,
          }}
        >
          {block.blocks.map((child, idx) => (
            <RichBlockView
              key={idx}
              theme={theme}
              hostId={hostId}
              projectId={projectId}
              block={child}
            />
          ))}
        </View>
      );
    case "list":
      return (
        <View style={{ gap: 5 }}>
          {block.items.map((itemBlocks, itemIdx) => (
            <View
              key={itemIdx}
              style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
            >
              <Text
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: fs.content,
                  lineHeight: fs.content * 1.55,
                  minWidth: block.ordered ? 20 : 12,
                  textAlign: block.ordered ? "right" : "center",
                }}
              >
                {block.ordered ? `${itemIdx + 1}.` : "•"}
              </Text>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                {itemBlocks.map((child, childIdx) => (
                  <RichBlockView
                    key={childIdx}
                    theme={theme}
                    hostId={hostId}
                    projectId={projectId}
                    block={child}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    case "table":
      return (
        <TableBlock
          theme={theme}
          hostId={hostId}
          projectId={projectId}
          rows={block.rows}
        />
      );
  }
}

export function RichContent({
  theme,
  hostId,
  projectId,
  html,
  baseUrl,
  emptyText = "暂无描述。",
}: {
  theme: Theme;
  hostId: string;
  projectId: string;
  html?: string | null;
  baseUrl?: string;
  emptyText?: string;
}) {
  const fs = fontSizes(theme);
  const blocks = useMemo(
    () => parseRichHtml(html, baseUrl, projectId),
    [html, baseUrl, projectId],
  );

  if (blocks.length === 0) {
    return (
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: fs.sm }}>
        {emptyText}
      </Text>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, idx) => (
        <RichBlockView
          key={idx}
          theme={theme}
          hostId={hostId}
          projectId={projectId}
          block={block}
        />
      ))}
    </View>
  );
}
