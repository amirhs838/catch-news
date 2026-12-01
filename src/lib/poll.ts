/**
 * منطق مشترک پایش اخبار:
 * دریافت از منابع -> تطبیق کلیدواژه -> ذخیره بدون تکرار -> ارسال خودکار تلگرام
 *
 * این ماژول توسط دو مسیر استفاده می‌شود:
 * - POST /api/news/fetch  (دکمه داشبورد و بررسی خودکار مرورگر)
 * - POST|GET /api/cron/poll (کرون سروری: Vercel Cron و GitHub Actions)
 */
import { ALL_SOURCES, FetchResponse, FetchStats, SourceId } from "@/lib/types";
import { collectSource, collectCustomSource } from "@/lib/news-sources";
import { matchKeywords } from "@/lib/fa-text";
import { buildNewsMessage, sendTelegramMessage } from "@/lib/telegram";
import { dataStore } from "@/lib/data-store";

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
  const settings = await dataStore.getSettings();

  const keywords = parseJsonArray(settings.keywords);

  if (keywords.length === 0) {
    throw new Error("هیچ کلمه کلیدی ثبت نشده است. ابتدا کلمات کلیدی را ذخیره کنید.");
  }

  // منابع فعال از لایه ذخیره‌سازی (پیش‌فرض + سایت‌های دلخواه کاربر)
  const allSources = await dataStore.listSources();
  const enabledSources = allSources.filter((s) => s.enabled);

  if (enabledSources.length === 0) {
    throw new Error("هیچ منبع خبری فعالی وجود ندارد. حداقل یک منبع را فعال کنید.");
  }

  const sourceNameById = new Map(
    allSources.map((s) => [s.id, s.name] as const),
  );

  // دریافت همزمان همه منابع فعال
  const results = await Promise.all(
    enabledSources.map((s) =>
      s.kind === "builtin"
        ? collectSource(s.id as SourceId, keywords)
        : collectCustomSource({ id: s.id, url: s.url, feedUrl: s.feedUrl }),
    ),
  );

  // اگر در طول دریافت فید RSS جدیدی برای منبع دلخواه پیدا شد، ذخیره می‌کنیم
  void Promise.all(
    results.map((r, i) => {
      const resolved = r.resolvedFeedUrl;
      if (!resolved) return Promise.resolve();
      const row = enabledSources[i];
      if (row.kind === "custom" && row.feedUrl !== resolved) {
        return dataStore
          .updateSource(row.id, { feedUrl: resolved })
          .catch(() => undefined);
      }
      return Promise.resolve();
    }),
  ).catch(() => undefined);

  const stats: FetchStats[] = [];
  const candidates: {
    guid: string;
    source: string;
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
  const existingSet = await dataStore.getExistingGuids(guids);
  const fresh = candidates
    .filter((c) => !existingSet.has(c.guid))
    .map((c) => ({
      guid: c.guid,
      source: c.source,
      sourceName:
        sourceNameById.get(c.source) ?? c.source,
      title: c.title,
      summary: c.summary,
      link: c.link,
      imageUrl: c.imageUrl,
      category: c.category,
      publishedAt: c.publishedAt,
      keywords: c.matched.join(","),
    }));

  const newItems = await dataStore.addNewsItems(fresh);

  for (const stat of stats) {
    stat.added = newItems.filter((n) => n.source === stat.source).length;
  }

  // ارسال خودکار: اخبار جدید بلافاصله به تلگرام می‌روند
  const telegram: FetchResponse["telegram"] = {
    attempted: 0,
    sent: 0,
    failed: 0,
  };

  const hasTelegram =
    settings.autoSend &&
    newItems.length > 0 &&
    settings.telegramToken &&
    settings.telegramChatId;

  if (hasTelegram) {
    const token = settings.telegramToken as string;
    const chatId = settings.telegramChatId as string;
    const startedAt = Date.now();
    const sentIds: string[] = [];
    let telegramError: string | undefined;
    let attempted = 0;

    for (const item of newItems) {
      if (attempted >= MAX_SENDS_PER_RUN) break;
      if (Date.now() - startedAt > SEND_BUDGET_MS) break;

      attempted++;
      telegram.attempted = attempted;
      const message = buildNewsMessage({
        title: item.title,
        source: item.source as SourceId,
        sourceName: sourceNameById.get(item.source) ?? null,
        category: item.category,
        keywords: item.keywords
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean),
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

    await dataStore.markSent(sentIds);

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
      guid: n.guid,
      source: n.source,
      sourceName: sourceNameById.get(n.source) ?? n.source,
      title: n.title,
      summary: n.summary,
      link: n.link,
      imageUrl: n.imageUrl,
      category: n.category,
      publishedAt: n.publishedAt ? n.publishedAt.toISOString() : null,
      keywords: n.keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
      sent: n.sent,
      createdAt: n.createdAt.toISOString(),
    })),
    telegram,
  };
}
