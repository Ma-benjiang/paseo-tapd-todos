import type { PluginHostProps } from "@getpaseo/plugin/client";

type Theme = PluginHostProps["theme"];

export const RADIUS = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 12,
  pill: 999,
} as const;

export type SemanticTone = "default" | "good" | "bad" | "warn" | "muted" | "accent";

export interface SoftColorSet {
  fg: string;
  bg: string;
  border: string;
}

export function fontSizes(theme: Theme) {
  return {
    sm: theme.fontSize?.sm ?? 12,
    base: theme.fontSize?.base ?? 14,
    lg: theme.fontSize?.lg ?? 16,
    xl: theme.fontSize?.xl ?? 20,
    content: theme.fontSize?.content ?? theme.fontSize?.base ?? 14,
    code: theme.fontSize?.code ?? 12,
  };
}

export function parseColorRgb(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6) {
    const raw = hex6[1];
    return [
      Number.parseInt(raw.slice(0, 2), 16),
      Number.parseInt(raw.slice(2, 4), 16),
      Number.parseInt(raw.slice(4, 6), 16),
    ];
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3) {
    const raw = hex3[1];
    return [
      Number.parseInt(raw[0] + raw[0], 16),
      Number.parseInt(raw[1] + raw[1], 16),
      Number.parseInt(raw[2] + raw[2], 16),
    ];
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }
  return null;
}

export function withAlpha(color: string, alpha: number): string {
  const rgb = parseColorRgb(color);
  if (!rgb) return color;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped})`;
}

export function isDarkTheme(theme: Theme): boolean {
  if (theme.appearance === "dark") return true;
  if (theme.appearance === "light") return false;
  const rgb = parseColorRgb(theme.colors.surface0);
  if (!rgb) return true;
  const lum = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
  return lum < 128;
}

export function hairline(theme: Theme): string {
  return withAlpha(theme.colors.border, isDarkTheme(theme) ? 0.55 : 0.72);
}

export function borderAccent(theme: Theme): string {
  return withAlpha(theme.colors.border, isDarkTheme(theme) ? 0.92 : 1);
}

export function hoverFill(theme: Theme): string {
  return withAlpha(theme.colors.foreground, isDarkTheme(theme) ? 0.055 : 0.045);
}

export function pressedFill(theme: Theme): string {
  return withAlpha(theme.colors.foreground, isDarkTheme(theme) ? 0.095 : 0.08);
}

export function selectedFill(theme: Theme): string {
  return withAlpha(theme.colors.accent, isDarkTheme(theme) ? 0.14 : 0.1);
}

export function softToneColors(theme: Theme, tone: SemanticTone): SoftColorSet {
  const dark = isDarkTheme(theme);
  const bgAlpha = dark ? 0.14 : 0.11;

  switch (tone) {
    case "good":
      return {
        fg: theme.colors.statusSuccess,
        bg: withAlpha(theme.colors.statusSuccess, bgAlpha),
        border: "transparent",
      };
    case "bad":
      return {
        fg: theme.colors.statusDanger,
        bg: withAlpha(theme.colors.statusDanger, bgAlpha),
        border: "transparent",
      };
    case "warn":
      return {
        fg: theme.colors.statusWarning,
        bg: withAlpha(theme.colors.statusWarning, bgAlpha),
        border: "transparent",
      };
    case "accent":
      return {
        fg: theme.colors.accent,
        bg: withAlpha(theme.colors.accent, bgAlpha),
        border: "transparent",
      };
    case "default":
      return {
        fg: theme.colors.foreground,
        bg: theme.colors.surface2,
        border: hairline(theme),
      };
    case "muted":
      return {
        fg: theme.colors.foregroundMuted,
        bg: theme.colors.surface2,
        border: hairline(theme),
      };
  }
}

export function isHovered(state: { pressed: boolean }): boolean {
  return Boolean((state as { pressed: boolean; hovered?: boolean }).hovered);
}
