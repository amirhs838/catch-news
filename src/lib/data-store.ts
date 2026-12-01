/**
 * لایه ذخیره‌سازی یکپارچه:
 *
 * - روی Vercel (وجود BLOB_READ_WRITE_TOKEN): بک‌اند Vercel Blob
 *   (فایل SQLite روی ورسل پایدار نیست، پس وضعیت به‌صورت JSON در Blob نگه داشته می‌شود)
 * - محلی: بک‌اند Prisma/SQLite
 */
import type {
  DataBackend,
  NewNewsItemInput,
  NewSourceInput,
  NewsItemRecord,
  SettingsRecord,
  SourceKind,
  SourceRecord,
} from "@/lib/data-store-types";
import { BUILTIN_SOURCES } from "@/lib/builtin-sources";

const STATE_PREFIX = "state/";
const MAX_NEWS_RECORDS = 500;
const KEEP_STATE_FILES = 5;
const MAX_CUSTOM_SOURCES = 20;

export type {
  DataBackend,
  NewNewsItemInput,
  NewSourceInput,
  NewsItemRecord,
  SettingsRecord,
  SourceKind,
  SourceRecord,
};

interface BlobState {
  version: 2;
  settings: SettingsRecord;
  sources: SourceRecord[];
  news: NewsItemRecord[];
}

function defaultSettings(): SettingsRecord {
  return {
    keywords: "[]",
    sources: '["isna","irna","shana"]',
    telegramToken: null,
    telegramChatId: null,
    autoSend: true,
  };
}

/** ساخت رکورد منابع پیش‌فرض؛ فعال‌بودن هرکدام از تنظیمات قدیمی خوانده می‌شود */
function seedBuiltinSources(settings: SettingsRecord): SourceRecord[] {
  let enabledIds: string[] = [];
  try {
    const parsed = JSON.parse(settings.sources);
    if (Array.isArray(parsed)) {
      enabledIds = parsed.filter((x) => typeof x === "string");
    }
  } catch {
    enabledIds = [];
  }
  const now = new Date();
  return BUILTIN_SOURCES.map((b) => ({
    id: b.id,
    name: b.name,
    url: b.url,
    feedUrl: b.feedUrl,
    kind: "builtin" as SourceKind,
    enabled: enabledIds.length === 0 ? true : enabledIds.includes(b.id),
    createdAt: now,
  }));
}

function defaultState(): BlobState {
  const settings = defaultSettings();
  return {
    version: 2,
    settings,
    sources: seedBuiltinSources(settings),
    news: [],
  };
}

function normalizeSourceRecord(raw: unknown): SourceRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SourceRecord>;
  if (!r.id || typeof r.id !== "string" || !r.name || typeof r.name !== "string") {
    return null;
  }
  return {
    id: r.id,
    name: r.name,
    url: typeof r.url === "string" ? r.url : "",
    feedUrl: typeof r.feedUrl === "string" ? r.feedUrl : "",
    kind: r.kind === "builtin" ? "builtin" : "custom",
    enabled: r.enabled !== false,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

/** تبدیل رکوردهای خبر از JSON (تاریخ‌های رشته‌ای) به رکورد با Date */
function normalizeNewsRecord(raw: unknown): NewsItemRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<NewsItemRecord>;
  if (!r.guid || typeof r.guid !== "string" || !r.title || typeof r.title !== "string") {
    return null;
  }
  return {
    id: typeof r.id === "string" ? r.id : crypto.randomUUID(),
    guid: r.guid,
    source: typeof r.source === "string" ? r.source : "unknown",
    sourceName: typeof r.sourceName === "string" ? r.sourceName : undefined,
    title: r.title,
    summary: r.summary ?? null,
    link: typeof r.link === "string" ? r.link : "",
    imageUrl: r.imageUrl ?? null,
    category: r.category ?? null,
    publishedAt: r.publishedAt ? new Date(r.publishedAt) : null,
    keywords: typeof r.keywords === "string" ? r.keywords : "",
    sent: r.sent === true,
    sentAt: r.sentAt ? new Date(r.sentAt) : null,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
  };
}

function normalizeState(raw: unknown): BlobState {
  if (!raw || typeof raw !== "object") return defaultState();
  const s = raw as Partial<BlobState>;
  const news = Array.isArray(s.news) ? s.news : [];
  const settings = { ...defaultSettings(), ...(s.settings ?? {}) };

  // مهاجرت از نسخه‌های قدیمی (بدون sources): seed منابع پیش‌فرض
  let sources = Array.isArray(s.sources)
    ? (s.sources.map(normalizeSourceRecord).filter(Boolean) as SourceRecord[])
    : [];
  if (sources.length === 0) {
    sources = seedBuiltinSources(settings);
  } else {
    // اطمینان از وجود منابع پیش‌فرض در state
    for (const b of seedBuiltinSources(settings)) {
      if (!sources.some((x) => x.id === b.id)) sources.push(b);
    }
  }

  return {
    version: 2,
    settings,
    sources,
    news: news
      .map(normalizeNewsRecord)
      .filter((n): n is NewsItemRecord => n !== null),
  };
}

function sortKey(r: NewsItemRecord): number {
  return (r.publishedAt ?? r.createdAt).getTime();
}

let writeChain: Promise<unknown> = Promise.resolve();

/** عملیات خواندن-اصلاح-نوشتن را روی همین instance سری می‌کند */
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => undefined);
  return run;
}

/**
 * فایل‌های وضعیت نسخه‌دار هستند (نام زمانی) چون بازنویسی فایل هم‌نام روی
 * Vercel Blob به‌خاطر کش CDN قابل اعتماد نیست. جدیدترین فایل بر اساس ترتیب
 * الفباییِ نام (که زمان صفر-پرشده است) خوانده می‌شود.
 *
 * نکته: فایل‌های عمومی Blob مستقیماً با fetch خوانده می‌شوند؛ متد get SDK
 * در نسخه 2.9 با توکن read-write روی URL عمومی پاسخ 404 برمی‌گرداند.
 */
async function readState(): Promise<BlobState> {
  try {
    const { list } = await import("@vercel/blob");
    const listing = await list({ prefix: STATE_PREFIX, limit: 1000 });
    const blobs = listing.blobs;
    if (blobs.length === 0) return defaultState();
    const newest = blobs[blobs.length - 1];
    const res = await fetch(newest.url, { cache: "no-store" });
    if (!res.ok) return defaultState();
    const text = await res.text();
    if (!text.trim()) return defaultState();
    return normalizeState(JSON.parse(text));
  } catch (err) {
    // هنوز فایل وضعیتی ساخته نشده یا خواندن ممکن نشد
    console.error("blob readState failed, using default:", err);
    return defaultState();
  }
}

async function writeState(state: BlobState): Promise<void> {
  const { put, list, del } = await import("@vercel/blob");

  // نام با زمان صفر-پرشده تا ترتیب الفبایی == ترتیب زمانی
  const ts = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(".", "");
  const name = `${STATE_PREFIX}${ts}-${crypto.randomUUID().slice(0, 8)}.json`;

  await put(name, JSON.stringify(state), {
    access: "public",
    contentType: "application/json",
  });

  // پاک کردن نسخه‌های قدیمی برای کنترل حجم استور
  try {
    const listing = await list({ prefix: STATE_PREFIX, limit: 1000 });
    const blobs = listing.blobs;
    if (blobs.length > KEEP_STATE_FILES) {
      const toDelete = blobs
        .slice(0, blobs.length - KEEP_STATE_FILES)
        .map((b) => b.url);
      if (toDelete.length > 0) await del(toDelete);
    }
  } catch (err) {
    console.error("blob cleanup failed:", err);
  }
}

function cloneRecord(r: NewsItemRecord): NewsItemRecord {
  return {
    ...r,
    publishedAt: r.publishedAt ? new Date(r.publishedAt) : null,
    createdAt: new Date(r.createdAt),
    sentAt: r.sentAt ? new Date(r.sentAt) : null,
  };
}

function cloneSource(r: SourceRecord): SourceRecord {
  return { ...r, createdAt: new Date(r.createdAt) };
}

const blobBackend: DataBackend = {
  async getSettings(): Promise<SettingsRecord> {
    const state = await readState();
    return { ...state.settings };
  },

  async listSources(): Promise<SourceRecord[]> {
    const state = await readState();
    return state.sources
      .map(cloneSource)
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "builtin" ? -1 : 1;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
  },

  async addSource(input: NewSourceInput): Promise<SourceRecord> {
    return serialize(async () => {
      const state = await readState();
      if (state.sources.some((s) => s.id === input.id)) {
        throw new Error("منبعی با این شناسه از قبل وجود دارد");
      }
      if (input.kind === "custom" && state.sources.filter((s) => s.kind === "custom").length >= MAX_CUSTOM_SOURCES) {
        throw new Error(`حداکثر ${MAX_CUSTOM_SOURCES} منبع دلخواه می‌توانید اضافه کنید`);
      }
      const record: SourceRecord = {
        id: input.id,
        name: input.name,
        url: input.url,
        feedUrl: input.feedUrl,
        kind: input.kind,
        enabled: input.enabled ?? true,
        createdAt: new Date(),
      };
      state.sources.push(record);
      await writeState(state);
      return cloneSource(record);
    });
  },

  async updateSource(
    id: string,
    patch: Partial<Pick<SourceRecord, "enabled" | "feedUrl">>,
  ): Promise<SourceRecord | null> {
    return serialize(async () => {
      const state = await readState();
      const row = state.sources.find((s) => s.id === id);
      if (!row) return null;
      if (patch.enabled !== undefined) row.enabled = patch.enabled;
      if (patch.feedUrl !== undefined) row.feedUrl = patch.feedUrl;
      await writeState(state);
      return cloneSource(row);
    });
  },

  async deleteSource(id: string): Promise<boolean> {
    return serialize(async () => {
      const state = await readState();
      const before = state.sources.length;
      state.sources = state.sources.filter((s) => s.id !== id);
      if (state.sources.length === before) return false;
      await writeState(state);
      return true;
    });
  },

  async updateSettings(patch: Partial<SettingsRecord>): Promise<SettingsRecord> {
    return serialize(async () => {
      const state = await readState();
      const settings = { ...state.settings, ...patch };
      await writeState({ ...state, settings });
      return { ...settings };
    });
  },

  async listNews(opts?: {
    status?: "all" | "unsent" | "sent";
    ids?: string[];
    limit?: number;
  }): Promise<NewsItemRecord[]> {
    const state = await readState();
    let items = state.news.map(cloneRecord);
    if (opts?.status === "unsent") items = items.filter((i) => !i.sent);
    if (opts?.status === "sent") items = items.filter((i) => i.sent);
    if (opts?.ids && opts.ids.length > 0) {
      const idSet = new Set(opts.ids);
      items = items.filter((i) => idSet.has(i.id));
    }
    const take = Math.min(Math.max(opts?.limit ?? 100, 1), 200);
    return items.sort((a, b) => sortKey(b) - sortKey(a)).slice(0, take);
  },

  async getNewsCounts(): Promise<{ total: number; unsent: number }> {
    const state = await readState();
    return {
      total: state.news.length,
      unsent: state.news.filter((i) => !i.sent).length,
    };
  },

  async getExistingGuids(guids: string[]): Promise<Set<string>> {
    if (guids.length === 0) return new Set();
    const state = await readState();
    const all = new Set(state.news.map((n) => n.guid));
    const out = new Set<string>();
    for (const g of guids) {
      if (all.has(g)) out.add(g);
    }
    return out;
  },

  async addNewsItems(items: NewNewsItemInput[]): Promise<NewsItemRecord[]> {
    return serialize(async () => {
      const state = await readState();
      const existing = new Set(state.news.map((n) => n.guid));
      const created: NewsItemRecord[] = [];
      const now = new Date();
      for (const item of items) {
        if (existing.has(item.guid)) continue;
        const record: NewsItemRecord = {
          id: crypto.randomUUID(),
          guid: item.guid,
          source: item.source,
          sourceName: item.sourceName,
          title: item.title,
          summary: item.summary,
          link: item.link,
          imageUrl: item.imageUrl,
          category: item.category,
          publishedAt: item.publishedAt,
          keywords: item.keywords,
          sent: false,
          sentAt: null,
          createdAt: now,
        };
        existing.add(item.guid);
        created.push(record);
        state.news.push(record);
      }
      if (created.length > 0) {
        state.news.sort((a, b) => sortKey(b) - sortKey(a));
        state.news = state.news.slice(0, MAX_NEWS_RECORDS);
        await writeState(state);
      }
      return created.map(cloneRecord);
    });
  },

  async markSent(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await serialize(async () => {
      const state = await readState();
      const idSet = new Set(ids);
      const now = new Date();
      let changed = false;
      for (const n of state.news) {
        if (idSet.has(n.id) && !n.sent) {
          n.sent = true;
          n.sentAt = now;
          changed = true;
        }
      }
      if (changed) await writeState(state);
    });
  },

  async clearNews(): Promise<void> {
    await serialize(async () => {
      const state = await readState();
      if (state.news.length > 0) {
        await writeState({ ...state, news: [] });
      }
    });
  },
};

function isBlobEnvironment(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

let backendPromise: Promise<DataBackend> | null = null;

async function getBackend(): Promise<DataBackend> {
  if (isBlobEnvironment()) return blobBackend;
  if (!backendPromise) {
    backendPromise = import("@/lib/data-store-prisma").then(
      (m) => m.prismaBackend,
    );
  }
  return backendPromise;
}

export function activeBackendName(): "blob" | "prisma" {
  return isBlobEnvironment() ? "blob" : "prisma";
}

export const dataStore = {
  getSettings: () => getBackend().then((b) => b.getSettings()),
  updateSettings: (patch: Partial<SettingsRecord>) =>
    getBackend().then((b) => b.updateSettings(patch)),
  listSources: () => getBackend().then((b) => b.listSources()),
  addSource: (input: NewSourceInput) =>
    getBackend().then((b) => b.addSource(input)),
  updateSource: (
    id: string,
    patch: Partial<Pick<SourceRecord, "enabled" | "feedUrl">>,
  ) => getBackend().then((b) => b.updateSource(id, patch)),
  deleteSource: (id: string) => getBackend().then((b) => b.deleteSource(id)),
  listNews: (
    opts?: { status?: "all" | "unsent" | "sent"; ids?: string[]; limit?: number },
  ) => getBackend().then((b) => b.listNews(opts)),
  getNewsCounts: () => getBackend().then((b) => b.getNewsCounts()),
  getExistingGuids: (guids: string[]) =>
    getBackend().then((b) => b.getExistingGuids(guids)),
  addNewsItems: (items: NewNewsItemInput[]) =>
    getBackend().then((b) => b.addNewsItems(items)),
  markSent: (ids: string[]) => getBackend().then((b) => b.markSent(ids)),
  clearNews: () => getBackend().then((b) => b.clearNews()),
};
