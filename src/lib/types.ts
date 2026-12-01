/**
 * انواع مشترک بین کلاینت و سرور
 */

export type SourceId = "isna" | "irna" | "shana";

export interface NewsItemDTO {
  id: string;
  guid: string;
  source: SourceId;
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
  sources: SourceId[];
  telegramChatId: string | null;
  hasToken: boolean;
  tokenHint: string | null;
  autoSend: boolean;
}

export interface FetchStats {
  source: SourceId;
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

export const ALL_SOURCES: SourceId[] = ["isna", "irna", "shana"];
