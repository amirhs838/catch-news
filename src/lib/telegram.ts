/**
 * ارسال پیام به ربات تلگرام از طریق Bot API
 */
import type { NewsItemDTO, SourceId } from "@/lib/types";
import { SOURCE_NAMES } from "@/lib/news-sources";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatFaDate(iso: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Tehran",
    }).format(d);
  } catch {
    return "";
  }
}

const SUMMARY_MAX_CHARS = 400;

export function buildNewsMessage(item: {
  title: string;
  source: SourceId;
  /** نام منبع برای سایت‌های دلخواه که در SOURCE_NAMES نیستند */
  sourceName?: string | null;
  category?: string | null;
  keywords: string[];
  publishedAt?: string | null;
  summary?: string | null;
  link: string;
}): string {
  const parts: string[] = [];
  parts.push(`<b>${escapeHtml(item.title)}</b>`);
  parts.push("");

  const sourceName =
    item.sourceName ?? SOURCE_NAMES[item.source] ?? item.source;
  const metaLines: string[] = [`منبع: ${escapeHtml(sourceName)}`];
  if (item.category) metaLines.push(`دسته‌بندی: ${escapeHtml(item.category)}`);
  if (item.keywords.length > 0) {
    metaLines.push(`کلیدواژه‌ها: ${item.keywords.map(escapeHtml).join("، ")}`);
  }
  const dateStr = formatFaDate(item.publishedAt ?? null);
  if (dateStr) metaLines.push(`زمان: ${dateStr}`);
  parts.push(metaLines.join("\n"));

  if (item.summary) {
    let summary = item.summary.trim();
    if (summary.length > SUMMARY_MAX_CHARS) {
      summary = summary.slice(0, SUMMARY_MAX_CHARS).trimEnd() + "…";
    }
    parts.push("");
    parts.push(escapeHtml(summary));
  }

  parts.push("");
  parts.push(`<a href="${escapeHtml(item.link)}">مشاهده متن کامل خبر</a>`);

  const text = parts.join("\n");
  // محدودیت طول پیام تلگرام
  return text.length > 4000 ? text.slice(0, 4000) : text;
}

export interface TelegramSendResult {
  ok: boolean;
  error?: string;
}

export async function sendTelegramMessage(
  token: string,
  chatId: string,
  text: string,
): Promise<TelegramSendResult> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });

    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; description?: string }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.description || `پاسخ نامعتبر از تلگرام (کد ${res.status})`,
      };
    }
    return { ok: true };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.name === "TimeoutError"
          ? "اتصال به تلگرام منقضی شد"
          : err.message
        : "خطای ناشناخته در اتصال به تلگرام";
    return { ok: false, error: msg };
  }
}

export function serializeNewsItem(
  item: {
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
    createdAt: Date;
  },
  sourceName?: string,
): NewsItemDTO {
  const resolvedName =
    sourceName ?? SOURCE_NAMES[item.source as SourceId] ?? item.source;
  return {
    id: item.id,
    guid: item.guid,
    source: item.source,
    sourceName: resolvedName,
    title: item.title,
    summary: item.summary,
    link: item.link,
    imageUrl: item.imageUrl,
    category: item.category,
    publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
    keywords: item.keywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean),
    sent: item.sent,
    createdAt: item.createdAt.toISOString(),
  };
}
