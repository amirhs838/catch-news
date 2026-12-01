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
  NewsItemRecord,
  SettingsRecord,
} from "@/lib/data-store-types";

const STATE_PATH = "catch-news-state.json";
const MAX_NEWS_RECORDS = 500;

export type {
  DataBackend,
  NewNewsItemInput,
  NewsItemRecord,
  SettingsRecord,
};

interface BlobState {
  version: 1;
  settings: SettingsRecord;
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

function defaultState(): BlobState {
  return { version: 1, settings: defaultSettings(), news: [] };
}

function normalizeState(raw: unknown): BlobState {
  if (!raw || typeof raw !== "object") return defaultState();
  const s = raw as Partial<BlobState>;
  const news = Array.isArray(s.news) ? s.news : [];
  const settings = { ...defaultSettings(), ...(s.settings ?? {}) };
  return {
    version: 1,
    settings,
    news: news.filter((n) => n && typeof n.guid === "string"),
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

async function readState(): Promise<BlobState> {
  try {
    const { get } = await import("@vercel/blob");
    const res = await get(STATE_PATH, {});
    if (!res || !res.body) return defaultState();
    const text = await new Response(res.body).text();
    if (!text.trim()) return defaultState();
    return normalizeState(JSON.parse(text));
  } catch (err) {
    // فایل هنوز ساخته نشده یا خواندن ممکن نشد
    console.error("blob readState failed, using default:", err);
    return defaultState();
  }
}

async function writeState(state: BlobState): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(STATE_PATH, JSON.stringify(state), {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

function cloneRecord(r: NewsItemRecord): NewsItemRecord {
  return {
    ...r,
    publishedAt: r.publishedAt ? new Date(r.publishedAt) : null,
    createdAt: new Date(r.createdAt),
    sentAt: r.sentAt ? new Date(r.sentAt) : null,
  };
}

const blobBackend: DataBackend = {
  async getSettings(): Promise<SettingsRecord> {
    const state = await readState();
    return { ...state.settings };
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
