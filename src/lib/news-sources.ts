/**
 * لایه دریافت اخبار از خبرگزاری‌ها:
 *
 * - منابع پیش‌فرض: ایسنا، ایرنا (RSS) و شانا (RSS + جستجوی مستقیم)
 * - سایت‌های دلخواه کاربر: تشخیص خودکار فید RSS و در غیر این صورت اسکرپ صفحه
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
  source: string;
  items: RawNewsItem[];
  error: string | null;
  /** اگر در طول دریافت، فید RSS بهتری پیدا شد اینجا برگردانده می‌شود */
  resolvedFeedUrl?: string | null;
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

    return { source, items: dedupe(rssItems), error: null, resolvedFeedUrl: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "خطای ناشناخته";
    return { source, items: [], error: msg, resolvedFeedUrl: null };
  }
}

/* ------------------------------------------------------------------ */
/* منابع دلخواه کاربر                                                  */
/* ------------------------------------------------------------------ */

const COMMON_FEED_SUFFIXES = ["/rss", "/feed", "/rss.xml"];
const RSS_PROBE_TIMEOUT_MS = 6000;

/** تلاش برای تجزیه آدرس به‌عنوان RSS؛ در موفقیت فهرست اخبار برمی‌گرداند */
async function tryRss(url: string): Promise<RawNewsItem[] | null> {
  try {
    const { ok, text } = await httpGet(url, RSS_PROBE_TIMEOUT_MS);
    if (!ok) return null;
    const items = parseRss(text, url);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

export interface FeedResolution {
  feedUrl: string;
  mode: "rss" | "scrape";
}

/**
 * تشخیص فید RSS یک سایت:
 * ۱) خود آدرس مستقیماً RSS است؟
 * ۲) تگ <link rel="alternate" type="application/rss+xml"> در HTML؟
 * ۳) مسیرهای رایج مثل /rss و /feed و /rss.xml؟
 */
export async function resolveFeed(rawUrl: string): Promise<FeedResolution> {
  const base = rawUrl.trim().replace(/\/+$/, "");

  // ۱) خود آدرس
  if (await tryRss(base)) return { feedUrl: base, mode: "rss" };

  // ۲) link rel=alternate در HTML صفحه
  try {
    const { ok, text } = await httpGet(base, RSS_PROBE_TIMEOUT_MS);
    if (ok) {
      const tags = text.match(/<link[^>]+>/gi) ?? [];
      let tried = 0;
      for (const tag of tags) {
        if (tried >= 2) break;
        if (!/rel=["']?alternate/i.test(tag)) continue;
        if (!/type=["']?application\/(rss|atom)\+xml/i.test(tag)) continue;
        const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
        if (!href) continue;
        tried++;
        const abs = toAbsolute(href, base);
        if (await tryRss(abs)) return { feedUrl: abs, mode: "rss" };
      }
    }
  } catch {
    /* ادامه با مسیرهای رایج */
  }

  // ۳) مسیرهای رایج
  for (const suffix of COMMON_FEED_SUFFIXES) {
    if (await tryRss(base + suffix)) {
      return { feedUrl: base + suffix, mode: "rss" };
    }
  }

  return { feedUrl: "", mode: "scrape" };
}

/** مسیرهایی که لینکشان خبر نیست (ناوبری سایت) */
const NON_ARTICLE_PATH_RE =
  /\/(tag|tags|category|categories|author|user|users|page|pages|search|contact|about|archive|rss|feed|feeds|login|register|signup|advert|ads|static|assets|comment)(\/|$)|\.(png|jpe?g|gif|svg|webp|pdf|xml|css|js|ico)$/i;

/**
 * اسکرپ عمومی صفحه اصلی یک سایت خبری:
 * - اول الگوی سیستم «صبا» (li.news) که در بسیاری از سایت‌های ایرانی رایج است
 * - سپس الگوی عمومی: لینک تیترها داخل article/h2/h3
 */
export async function scrapeGenericNews(url: string): Promise<RawNewsItem[]> {
  let html = "";
  try {
    const { ok, text } = await httpGet(url, SEARCH_TIMEOUT_MS);
    if (!ok) return [];
    html = text;
  } catch {
    return [];
  }

  let origin = url;
  try {
    origin = new URL(url).origin;
  } catch {
    /* نگه داشتن url */
  }

  const $ = cheerio.load(html);
  const out: RawNewsItem[] = [];
  const seen = new Set<string>();

  // الگوی صبا
  $("li.news").each((_, el) => {
    if (out.length >= 40) return;
    const anchor = $(el).find("h3 a").first();
    const href = anchor.attr("href") ?? "";
    const title = cleanText(anchor.text());
    if (!href || !title) return;
    const link = toAbsolute(href, origin);
    if (seen.has(link)) return;
    seen.add(link);
    const summary = cleanText($(el).find("div.desc p").first().text());
    const imgEl = $(el).find("figure img").first();
    const img = imgEl.attr("src") ?? imgEl.attr("data-src") ?? null;
    out.push({
      guid: deriveGuid(link),
      title,
      summary: summary || null,
      link,
      imageUrl: img ? toAbsolute(img, origin) : null,
      category: null,
      publishedAt: null,
    });
  });

  if (out.length > 0) return out;

  // الگوی عمومی
  const anchors = $("article a[href], h2 a[href], h3 a[href]").toArray();
  for (const el of anchors) {
    if (out.length >= 30) break;
    const $a = $(el);
    const href = $a.attr("href") ?? "";
    const title = cleanText($a.text()) || cleanText($a.attr("title"));
    if (!href || !title || title.length < 10) continue;

    const link = toAbsolute(href, origin);
    try {
      const u = new URL(link);
      if (u.hostname !== new URL(origin).hostname) continue; // فقط همان دامنه
      if (NON_ARTICLE_PATH_RE.test(u.pathname)) continue;
      if (u.pathname === "/" || u.pathname.length < 2) continue;
    } catch {
      continue;
    }
    if (seen.has(link)) continue;

    const container = $a.closest("article, li, div");
    const summary = cleanText(container.find("p").first().text());
    const imgEl = container.find("img").first();
    let img = imgEl.attr("src") ?? imgEl.attr("data-src") ?? null;
    if (img && (img.startsWith("data:") || img.includes(".svg"))) img = null;

    const timeAttr =
      container.find("time[datetime]").first().attr("datetime") ?? null;
    let publishedAt: Date | null = null;
    if (timeAttr) {
      const d = new Date(timeAttr);
      if (!Number.isNaN(d.getTime())) publishedAt = d;
    }

    seen.add(link);
    out.push({
      guid: deriveGuid(link),
      title,
      summary: summary && summary !== title ? summary : null,
      link,
      imageUrl: img ? toAbsolute(img, origin) : null,
      category: null,
      publishedAt,
    });
  }

  return out;
}

/**
 * دریافت اخبار از یک سایت دلخواه کاربر:
 * فید شناخته‌شده → خود آدرس → مسیرهای رایج → اسکرپ صفحه
 */
export async function collectCustomSource(source: {
  id: string;
  url: string;
  feedUrl?: string;
}): Promise<SourceFetchResult> {
  const base = source.url.trim().replace(/\/+$/, "");

  const candidates: string[] = [];
  if (source.feedUrl) candidates.push(source.feedUrl);
  candidates.push(base);
  for (const s of COMMON_FEED_SUFFIXES) candidates.push(base + s);

  let lastError: string | null = null;
  const seen = new Set<string>();

  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);
    if (seen.size > 5) break;
    try {
      const { ok, status, text } = await httpGet(url, RSS_PROBE_TIMEOUT_MS);
      if (!ok) {
        lastError = `دریافت فید با خطا مواجه شد (کد ${status})`;
        continue;
      }
      const items = parseRss(text, url);
      if (items.length > 0) {
        return {
          source: source.id,
          items: dedupe(items).slice(0, 50),
          error: null,
          resolvedFeedUrl: url,
        };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : "خطای ناشناخته";
    }
  }

  // اسکرپ HTML صفحه اصلی
  const scraped = await scrapeGenericNews(base);
  if (scraped.length > 0) {
    return {
      source: source.id,
      items: scraped.slice(0, 40),
      error: null,
      resolvedFeedUrl: null,
    };
  }

  return {
    source: source.id,
    items: [],
    error: lastError ?? "هیچ خبری از این سایت استخراج نشد",
    resolvedFeedUrl: null,
  };
}
