/**
 * انواع مشترک بین کلاینت و سرور
 */

/** شناسه منابع پیش‌فرض */
export type SourceId = "isna" | "irna" | "shana";

export type SourceKind = "builtin" | "custom";

export interface SourceDTO {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
  kind: SourceKind;
  enabled: boolean;
}

export interface NewsItemDTO {
  id: string;
  guid: string;
  source: string;
  sourceName: string;
  title: string;
  summary: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  publishedAt: string | null;
  keywords: string[];
  sent: boolean;
  createdAt: string;
}

export interface SettingsDTO {
  keywords: string[];
  telegramChatId: string | null;
  hasToken: boolean;
  tokenHint: string | null;
  autoSend: boolean;
}

export interface FetchStats {
  source: string;
  fetched: number;
  matched: number;
  added: number;
  error: string | null;
}

export interface FetchResponse {
  ok: boolean;
  stats: FetchStats[];
  newItems: NewsItemDTO[];
  telegram: { attempted: number; sent: number; failed: number; error?: string };
}

export interface SendResultItem {
  id: string;
  title: string;
  ok: boolean;
  error?: string;
}

export interface SendResponse {
  ok: boolean;
  sentCount: number;
  failCount: number;
  results: SendResultItem[];
  error?: string;
}

export const SOURCE_META: Record<
  SourceId,
  { name: string; badgeClass: string }
> = {
  isna: {
    name: "ایسنا",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  irna: {
    name: "ایرنا",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
  },
  shana: {
    name: "شانا",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

/** ظاهر پیش‌فرض بَج برای سایت‌های دلخواه کاربر */
export const CUSTOM_SOURCE_BADGE_CLASS =
  "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950 dark:text-purple-300 dark:border-purple-800";

export const ALL_SOURCES: SourceId[] = ["isna", "irna", "shana"];

export function toSourceDTO(r: {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
  kind: string;
  enabled: boolean;
}): SourceDTO {
  return {
    id: r.id,
    name: r.name,
    url: r.url,
    feedUrl: r.feedUrl,
    kind: r.kind === "builtin" ? "builtin" : "custom",
    enabled: r.enabled,
  };
}
