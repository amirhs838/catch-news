/**
 * بک‌اند Prisma (SQLite) برای محیط محلی توسعه
 * روی Vercel از بک‌اند Blob استفاده می‌شود (data-store.ts)
 */
import { PrismaClient } from "@prisma/client";
import type {
  DataBackend,
  NewNewsItemInput,
  NewSourceInput,
  NewsItemRecord,
  SettingsRecord,
  SourceRecord,
} from "@/lib/data-store-types";
import { BUILTIN_SOURCES } from "@/lib/builtin-sources";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

const SETTINGS_ID = "singleton";

function toSourceRecord(r: {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
  kind: string;
  enabled: boolean;
  createdAt: Date;
}): SourceRecord {
  return {
    id: r.id,
    name: r.name,
    url: r.url,
    feedUrl: r.feedUrl,
    kind: r.kind === "builtin" ? "builtin" : "custom",
    enabled: r.enabled,
    createdAt: r.createdAt,
  };
}

export const prismaBackend: DataBackend = {
  async getSettings(): Promise<SettingsRecord> {
    let s = await prisma.settings.findUnique({ where: { id: SETTINGS_ID } });
    if (!s) {
      s = await prisma.settings.create({ data: { id: SETTINGS_ID } });
    }
    return {
      keywords: s.keywords,
      sources: s.sources,
      telegramToken: s.telegramToken,
      telegramChatId: s.telegramChatId,
      autoSend: s.autoSend,
    };
  },

  async updateSettings(
    patch: Partial<SettingsRecord>,
  ): Promise<SettingsRecord> {
    await prisma.settings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...patch },
      update: patch,
    });
    const s = await prisma.settings.findUniqueOrThrow({
      where: { id: SETTINGS_ID },
    });
    return {
      keywords: s.keywords,
      sources: s.sources,
      telegramToken: s.telegramToken,
      telegramChatId: s.telegramChatId,
      autoSend: s.autoSend,
    };
  },

  async listSources(): Promise<SourceRecord[]> {
    let rows = await prisma.source.findMany({ orderBy: [{ createdAt: "asc" }] });

    // seed منابع پیش‌فرض در اولین اجرا؛ فعال‌بودن از تنظیمات قدیمی خوانده می‌شود
    if (rows.length === 0) {
      const s = await this.getSettings();
      let enabledIds: string[] = [];
      try {
        const parsed = JSON.parse(s.sources);
        if (Array.isArray(parsed)) {
          enabledIds = parsed.filter((x) => typeof x === "string");
        }
      } catch {
        enabledIds = [];
      }
      for (const b of BUILTIN_SOURCES) {
        await prisma.source.upsert({
          where: { id: b.id },
          update: {},
          create: {
            id: b.id,
            name: b.name,
            url: b.url,
            feedUrl: b.feedUrl,
            kind: "builtin",
            enabled: enabledIds.length === 0 ? true : enabledIds.includes(b.id),
          },
        });
      }
      rows = await prisma.source.findMany({ orderBy: [{ createdAt: "asc" }] });
    }

    return rows
      .map(toSourceRecord)
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "builtin" ? -1 : 1;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
  },

  async addSource(input: NewSourceInput): Promise<SourceRecord> {
    const row = await prisma.source.create({
      data: {
        id: input.id,
        name: input.name,
        url: input.url,
        feedUrl: input.feedUrl,
        kind: input.kind,
        enabled: input.enabled ?? true,
      },
    });
    return toSourceRecord(row);
  },

  async updateSource(
    id: string,
    patch: Partial<Pick<SourceRecord, "enabled" | "feedUrl">>,
  ): Promise<SourceRecord | null> {
    try {
      const row = await prisma.source.update({ where: { id }, data: patch });
      return toSourceRecord(row);
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "P2025"
      ) {
        return null;
      }
      throw err;
    }
  },

  async deleteSource(id: string): Promise<boolean> {
    try {
      await prisma.source.delete({ where: { id } });
      return true;
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "P2025"
      ) {
        return false;
      }
      throw err;
    }
  },

  async listNews(opts?: {
    status?: "all" | "unsent" | "sent";
    ids?: string[];
    limit?: number;
  }): Promise<NewsItemRecord[]> {
    const where: {
      sent?: boolean;
      id?: { in: string[] };
    } = {};
    if (opts?.status === "unsent") where.sent = false;
    if (opts?.status === "sent") where.sent = true;
    if (opts?.ids && opts.ids.length > 0) where.id = { in: opts.ids };

    const take = Math.min(Math.max(opts?.limit ?? 100, 1), 200);
    const rows = await prisma.newsItem.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: 400,
    });

    // مرتب‌سازی یکسان در هر دو بک‌اند: جدیدترین (publishedAt یا createdAt)
    return rows
      .sort((a, b) => sortKey(b) - sortKey(a))
      .slice(0, take);
  },

  async getNewsCounts(): Promise<{ total: number; unsent: number }> {
    const [total, unsent] = await Promise.all([
      prisma.newsItem.count(),
      prisma.newsItem.count({ where: { sent: false } }),
    ]);
    return { total, unsent };
  },

  async getExistingGuids(guids: string[]): Promise<Set<string>> {
    if (guids.length === 0) return new Set();
    const rows = await prisma.newsItem.findMany({
      where: { guid: { in: guids } },
      select: { guid: true },
    });
    return new Set(rows.map((r) => r.guid));
  },

  async addNewsItems(items: NewNewsItemInput[]): Promise<NewsItemRecord[]> {
    const created: NewsItemRecord[] = [];
    for (const item of items) {
      try {
        const row = await prisma.newsItem.create({ data: item });
        created.push(row);
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002"
        ) {
          continue;
        }
        throw err;
      }
    }
    return created;
  },

  async markSent(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await prisma.newsItem.updateMany({
      where: { id: { in: ids } },
      data: { sent: true, sentAt: new Date() },
    });
  },

  async clearNews(): Promise<void> {
    await prisma.newsItem.deleteMany({});
  },
};

function sortKey(r: NewsItemRecord): number {
  return (r.publishedAt ?? r.createdAt).getTime();
}
