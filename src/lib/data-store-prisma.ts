/**
 * بک‌اند Prisma (SQLite) برای محیط محلی توسعه
 * روی Vercel از بک‌اند Blob استفاده می‌شود (data-store.ts)
 */
import { PrismaClient } from "@prisma/client";
import type {
  DataBackend,
  NewNewsItemInput,
  NewsItemRecord,
  SettingsRecord,
} from "@/lib/data-store";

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
