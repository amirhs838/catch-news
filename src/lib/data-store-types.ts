/**
 * تایپ‌های لایه ذخیره‌سازی (بدون وابستگی سرور)
 */

export interface SettingsRecord {
  keywords: string; // آرایه JSON از کلمات کلیدی
  sources: string; // آرایه JSON قدیمی از منابع فعال (legacy؛ فقط برای مهاجرت seed)
  telegramToken: string | null;
  telegramChatId: string | null;
  autoSend: boolean;
}

export type SourceKind = "builtin" | "custom";

export interface SourceRecord {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
  kind: SourceKind;
  enabled: boolean;
  createdAt: Date;
}

export interface NewSourceInput {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
  kind: SourceKind;
  enabled?: boolean;
}

export interface NewsItemRecord {
  id: string;
  guid: string;
  source: string;
  /** نام منبع هنگام ثبت؛ برای نمایش بعد از حذف منبع */
  sourceName?: string;
  title: string;
  summary: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  publishedAt: Date | null;
  keywords: string;
  sent: boolean;
  sentAt: Date | null;
  createdAt: Date;
}

export interface NewNewsItemInput {
  guid: string;
  source: string;
  sourceName?: string;
  title: string;
  summary: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  publishedAt: Date | null;
  keywords: string;
}

export interface DataBackend {
  getSettings(): Promise<SettingsRecord>;
  updateSettings(patch: Partial<SettingsRecord>): Promise<SettingsRecord>;
  listSources(): Promise<SourceRecord[]>;
  addSource(input: NewSourceInput): Promise<SourceRecord>;
  updateSource(
    id: string,
    patch: Partial<Pick<SourceRecord, "enabled" | "feedUrl">>,
  ): Promise<SourceRecord | null>;
  deleteSource(id: string): Promise<boolean>;
  listNews(opts?: {
    status?: "all" | "unsent" | "sent";
    ids?: string[];
    limit?: number;
  }): Promise<NewsItemRecord[]>;
  getNewsCounts(): Promise<{ total: number; unsent: number }>;
  getExistingGuids(guids: string[]): Promise<Set<string>>;
  addNewsItems(items: NewNewsItemInput[]): Promise<NewsItemRecord[]>;
  markSent(ids: string[]): Promise<void>;
  clearNews(): Promise<void>;
}
