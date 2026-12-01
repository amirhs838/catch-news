/**
 * منطق مشترک پایش اخبار:
 * دریافت از منابع -> تطبیق کلیدواژه -> ذخیره بدون تکرار -> ارسال خودکار تلگرام
 *
 * این ماژول توسط دو مسیر استفاده می‌شود:
 * - POST /api/news/fetch  (دکمه داشبورد و بررسی خودکار مرورگر)
 * - POST|GET /api/cron/poll (کرون سروری: Vercel Cron و GitHub Actions)
 */
import { db } from "@/lib/db";
import { ALL_SOURCES, FetchResponse, FetchStats, SourceId } from "@/lib/types";
import { collectSource } from "@/lib/news-sources";
import { matchKeywords } from "@/lib/fa-text";
import { buildNewsMessage, sendTelegramMessage } from "@/lib/telegram";

const SETTINGS_ID = "singleton";
const SEND_DELAY_MS = 250;
const MAX_SENDS_PER_RUN = 25;
// بودجه زمانی ارسال‌ها؛ باقیمانده در اجرای بعدی کرون ارسال می‌شود
const SEND_BUDGET_MS = 45000;

function parseJsonArray(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function runPoll(): Promise<FetchResponse> {
  let settings = await db.settings.findUnique({ where: { id: SETTINGS_ID } });
  if (!settings) {
    settings = await db.settings.create({ data: { id: SETTINGS_ID } });
  }

  const keywords = parseJsonArray(settings.keywords);
  const sources = parseJsonArray(settings.sources).filter((s): s is SourceId =>
    ALL_SOURCES.includes(s as SourceId),
  );

  if (keywords.length === 0) {
    throw new Error("هیچ کلمه کلیدی ثبت نشده است. ابتدا کلمات کلیدی را ذخیره کنید.");
  }

  // دریافت همزمان همه منابع فعال
  const results = await Promise.all(
    sources.map((source) => collectSource(source, keywords)),
  );

  const stats: FetchStats[] = [];
  const candidates: {
    guid: string;
    source: SourceId;
    title: string;
    summary: string | null;
    link: string;
    imageUrl: string | null;
    category: string | null;
    publishedAt: Date | null;
    matched: string[];
  }[] = [];

  for (const result of results) {
    let matched = 0;
    for (const item of result.items) {
      const text = `${item.title}\n${item.summary ?? ""}`;
      const matchedKeywords = matchKeywords(text, keywords);
      if (matchedKeywords.length === 0) continue;
      matched++;
      candidates.push({
        guid: item.guid,
        source: result.source,
        title: item.title,
        summary: item.summary,
        link: item.link,
        imageUrl: item.imageUrl,
        category: item.category,
        publishedAt: item.publishedAt,
        matched: matchedKeywords,
      });
    }
    stats.push({
      source: result.source,
      fetched: result.items.length,
      matched,
      added: 0,
      error: result.error,
    });
  }

  if (candidates.length === 0) {
    return {
      ok: true,
      stats,
      newItems: [],
      telegram: { attempted: 0, sent: 0, failed: 0 },
    };
  }

  // حذف مواردی که قبلاً ثبت شده‌اند
  const guids = candidates.map((c) => c.guid);
  const existing = await db.newsItem.findMany({
    where: { guid: { in: guids } },
    select: { guid: true },
  });
  const existingSet = new Set(existing.map((e) => e.guid));
  const fresh = candidates.filter((c) => !existingSet.has(c.guid));

  const newItems: {
    id: string;
    source: SourceId;
    title: string;
    summary: string | null;
    link: string;
    imageUrl: string | null;
    category: string | null;
    publishedAt: Date | null;
    matched: string[];
    sent: boolean;
    createdAt: Date;
  }[] = [];

  for (const c of fresh) {
    try {
      const created = await db.newsItem.create({
        data: {
          guid: c.guid,
          source: c.source,
          title: c.title,
          summary: c.summary,
          link: c.link,
          imageUrl: c.imageUrl,
          category: c.category,
          publishedAt: c.publishedAt,
          keywords: c.matched.join(","),
        },
      });
      newItems.push({
        id: created.id,
        source: c.source,
        title: created.title,
        summary: created.summary,
        link: created.link,
        imageUrl: created.imageUrl,
        category: created.category,
        publishedAt: created.publishedAt,
        matched: c.matched,
        sent: false,
        createdAt: created.createdAt,
      });
    } catch (err) {
      // P2002: رکورد تکراری (اجرای همزمان کرون و داشبورد)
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

  for (const stat of stats) {
    stat.added = newItems.filter((n) => n.source === stat.source).length;
  }

  // ارسال خودکار: اخبار جدید بلافاصله به تلگرام می‌روند
  const telegram: FetchResponse["telegram"] = {
    attempted: 0,
    sent: 0,
    failed: 0,
  };

  if (
    settings.autoSend &&
    newItems.length > 0 &&
    settings.telegramToken &&
    settings.telegramChatId
  ) {
    const token = settings.telegramToken;
    const chatId = settings.telegramChatId;
    const startedAt = Date.now();
    const sentIds: string[] = [];
    let telegramError: string | undefined;
    let attempted = 0;

    for (const item of newItems) {
      if (attempted >= MAX_SENDS_PER_RUN) break;
      if (Date.now() - startedAt > SEND_BUDGET_MS) break;

      telegram.attempted = ++attempted;
      const message = buildNewsMessage({
        title: item.title,
        source: item.source,
        category: item.category,
        keywords: item.matched,
        publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
        summary: item.summary,
        link: item.link,
      });
      const result = await sendTelegramMessage(token, chatId, message);
      if (result.ok) {
        telegram.sent++;
        sentIds.push(item.id);
      } else {
        telegram.failed++;
        telegramError = result.error;
      }
      await new Promise((r) => setTimeout(r, SEND_DELAY_MS));
    }

    if (sentIds.length > 0) {
      await db.newsItem.updateMany({
        where: { id: { in: sentIds } },
        data: { sent: true, sentAt: new Date() },
      });
    }

    for (const item of newItems) {
      if (sentIds.includes(item.id)) item.sent = true;
    }
    if (telegramError) telegram.error = telegramError;
  }

  return {
    ok: true,
    stats,
    newItems: newItems.map((n) => ({
      id: n.id,
      guid: "",
      source: n.source,
      title: n.title,
      summary: n.summary,
      link: n.link,
      imageUrl: n.imageUrl,
      category: n.category,
      publishedAt: n.publishedAt ? n.publishedAt.toISOString() : null,
      keywords: n.matched,
      sent: n.sent,
      createdAt: n.createdAt.toISOString(),
    })),
    telegram,
  };
}
