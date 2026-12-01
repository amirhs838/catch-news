/**
 * تایپ‌های لایه ذخیره‌سازی (بدون وابستگی سرور)
 */

export interface SettingsRecord {
  keywords: string; // آرایه JSON از کلمات کلیدی
  sources: string; // آرایه JSON از منابع فعال
  telegramToken: string | null;
  telegramChatId: string | null;
  autoSend: boolean;
}

export interface NewsItemRecord {
  id: string;
  guid: string;
  source: string;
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
