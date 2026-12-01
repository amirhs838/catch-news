/**
 * لایه دریافت اخبار از خبرگزاری‌های ایسنا، ایرنا و شانا
 *
 * - ایسنا و ایرنا: RSS صفحه اصلی (جستجوی وب‌سایت آن‌ها پشت Cloudflare است)
 * - شانا: RSS صفحه اصلی + جستجوی مستقیم هر کلمه کلیدی در سایت
 */
import { XMLParser } from "fast-xml-parser";
import * as cheerio from "cheerio";
import type { SourceId } from "@/lib/types";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const RSS_TIMEOUT_MS = 10000;
const SEARCH_TIMEOUT_MS = 8000;
const MAX_SEARCH_KEYWORDS = 8;

export interface RawNewsItem {
  guid: string;
  title: string;
  summary: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  publishedAt: Date | null;
}

const SOURCE_RSS: Record<SourceId, string> = {
  isna: "https://www.isna.ir/rss",
  irna: "https://www.irna.ir/rss",
  shana: "https://www.shana.ir/rss",
};

export const SOURCE_NAMES: Record<SourceId, string> = {
  isna: "ایسنا",
  irna: "ایرنا",
  shana: "شانا",
};

async function httpGet(
  url: string,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; text: string }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/xhtml+xml, application/xml, text/xml, text/html, */*",
      "Accept-Language": "fa,en;q=0.8",
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

/**
 * ساخت شناسه یکتا از لینک خبر (نوع + شناسه مقاله) برای حذف تکراری‌ها
 * مثال: /news/86337998/...  ->  news-86337998
 */
function deriveGuid(link: string): string {
  try {
    const u = new URL(link);
    const m = u.pathname.match(/\/([a-zA-Z]+)\/(\d{4,})(?:\/|$)/);
    if (m) return `${m[1].toLowerCase()}-${m[2]}`;
    return u.toString();
  } catch {
    return link;
  }
}

function toAbsolute(url: string, base: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${base.replace(/\/$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

function cleanText(s: string | undefined | null): string {
  if (!s) return "";
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCategory(cat: unknown): string | null {
  if (!cat) return null;
  const arr = Array.isArray(cat) ? cat : [cat];
  const first = arr[0];
  if (!first) return null;
  if (typeof first === "string") return cleanText(first);
  if (typeof first === "object" && "#text" in (first as Record<string, unknown>)) {
    return cleanText(String((first as Record<string, unknown>)["#text"]));
  }
  return null;
}

interface RssItemShape {
  title?: unknown;
  link?: unknown;
  description?: unknown;
  guid?: unknown;
  pubDate?: unknown;
  category?: unknown;
  enclosure?: unknown;
}

function parseRss(xml: string, baseUrl: string): RawNewsItem[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
  });

  let channel: Record<string, unknown> | undefined;
  try {
    const parsed = parser.parse(xml) as Record<string, unknown>;
    const rss = parsed?.rss as Record<string, unknown> | undefined;
    channel = rss?.channel as Record<string, unknown> | undefined;
  } catch {
    return [];
  }

  const rawItems = channel?.item;
  if (!rawItems) return [];
  const items: RssItemShape[] = Array.isArray(rawItems)
    ? (rawItems as RssItemShape[])
    : [rawItems as RssItemShape];

  const out: RawNewsItem[] = [];
  for (const it of items) {
    const link = cleanText(String(it.link ?? ""));
    const title = cleanText(String(it.title ?? ""));
    if (!link || !title) continue;

    let imageUrl: string | null = null;
    const enc = it.enclosure as Record<string, string> | undefined;
    if (enc?.["@_url"]) imageUrl = toAbsolute(String(enc["@_url"]), baseUrl);

    let publishedAt: Date | null = null;
    if (it.pubDate) {
      const d = new Date(String(it.pubDate));
      if (!Number.isNaN(d.getTime())) publishedAt = d;
    }

    out.push({
      guid: deriveGuid(link),
      title,
      summary: cleanText(String(it.description ?? "")) || null,
      link,
      imageUrl,
      category: extractCategory(it.category),
      publishedAt,
    });
  }
  return out;
}

async function fetchSourceRss(source: SourceId): Promise<RawNewsItem[]> {
  const url = SOURCE_RSS[source];
  const { ok, status, text } = await httpGet(url, RSS_TIMEOUT_MS);
  if (!ok) throw new Error(`دریافت RSS با خطا مواجه شد (کد ${status})`);
  const items = parseRss(text, `https://www.${source === "isna" ? "isna" : source === "irna" ? "irna" : "shana"}.ir`);
  if (items.length === 0) throw new Error("RSS خالی بود یا قابل تجزیه نبود");
  return items;
}

/**
 * جستجوی کلمه کلیدی در وب‌سایت شانا (اسکرپ HTML نتایج جستجو)
 */
async function fetchShanaSearch(keyword: string): Promise<RawNewsItem[]> {
  const url = `https://www.shana.ir/search?q=${encodeURIComponent(keyword)}`;
  const { ok, text } = await httpGet(url, SEARCH_TIMEOUT_MS);
  if (!ok) return [];

  const $ = cheerio.load(text);
  const base = "https://www.shana.ir";
  const out: RawNewsItem[] = [];

  $("li.news").each((_, el) => {
    const anchor = $(el).find("h3 a").first();
    const href = anchor.attr("href") ?? "";
    const title = cleanText(anchor.text());
    if (!href || !title) return;

    const link = toAbsolute(href, base);
    const summary = cleanText($(el).find("div.desc p").first().text());
    const img = $(el).find("figure img").attr("src") ?? null;

    out.push({
      guid: deriveGuid(link),
      title,
      summary: summary || null,
      link,
      imageUrl: img ? toAbsolute(img, base) : null,
      category: null,
      publishedAt: null,
    });
  });

  return out;
}

function dedupe(items: RawNewsItem[]): RawNewsItem[] {
  const seen = new Map<string, RawNewsItem>();
  for (const it of items) {
    if (!seen.has(it.guid)) seen.set(it.guid, it);
  }
  return Array.from(seen.values());
}

export interface SourceFetchResult {
  source: SourceId;
  items: RawNewsItem[];
  error: string | null;
}

/**
 * دریافت همه اخبار یک منبع (RSS + در صورت وجود، جستجوی کلیدواژه‌ها)
 */
export async function collectSource(
  source: SourceId,
  keywords: string[],
): Promise<SourceFetchResult> {
  try {
    const rssItems = await fetchSourceRss(source);

    // شانا امکان جستجوی مستقیم دارد؛ برای پوشش بیشتر هر کلمه کلیدی را جستجو می‌کنیم
    if (source === "shana" && keywords.length > 0) {
      const searchKeywords = keywords.slice(0, MAX_SEARCH_KEYWORDS);
      const results = await Promise.allSettled(
        searchKeywords.map((kw) => fetchShanaSearch(kw)),
      );
      for (const r of results) {
        if (r.status === "fulfilled") rssItems.push(...r.value);
      }
    }

    return { source, items: dedupe(rssItems), error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطای ناشناخته";
    return { source, items: [], error: msg };
  }
}
