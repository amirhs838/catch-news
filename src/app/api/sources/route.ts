import { NextRequest, NextResponse } from "next/server";
import { dataStore } from "@/lib/data-store";
import { resolveFeed, scrapeGenericNews } from "@/lib/news-sources";
import { toSourceDTO } from "@/lib/types";

export const dynamic = "force-dynamic";
// تشخیص فید ممکن است چند درخواست HTTP طول بکشد
export const maxDuration = 60;

const MAX_CUSTOM_SOURCES = 20;
const MAX_NAME_LENGTH = 60;

/** نرمال‌سازی آدرس برای مقایسه و جلوگیری از ثبت تکراری */
function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const rows = await dataStore.listSources();
    return NextResponse.json({ sources: rows.map(toSourceDTO) });
  } catch (err) {
    console.error("GET /api/sources failed:", err);
    return NextResponse.json(
      { error: "خطا در خواندن فهرست منابع" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { name?: unknown; url?: unknown };

    const name =
      typeof body.name === "string" ? body.name.trim().slice(0, MAX_NAME_LENGTH) : "";
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";

    if (!name) {
      return NextResponse.json(
        { error: "نام منبع را وارد کنید (مثلاً مهر یا خبرآنلاین)" },
        { status: 400 },
      );
    }
    if (!rawUrl) {
      return NextResponse.json(
        { error: "آدرس سایت را وارد کنید" },
        { status: 400 },
      );
    }
    const url = normalizeUrl(rawUrl);
    if (!url) {
      return NextResponse.json(
        { error: "آدرس نامعتبر است؛ باید با http یا https شروع شود" },
        { status: 400 },
      );
    }

    const existing = await dataStore.listSources();
    if (existing.some((s) => normalizeUrl(s.url) === url)) {
      return NextResponse.json(
        { error: "این آدرس قبلاً اضافه شده است" },
        { status: 400 },
      );
    }
    const customCount = existing.filter((s) => s.kind === "custom").length;
    if (customCount >= MAX_CUSTOM_SOURCES) {
      return NextResponse.json(
        {
          error: `حداکثر ${MAX_CUSTOM_SOURCES} منبع دلخواه می‌توانید اضافه کنید`,
        },
        { status: 400 },
      );
    }

    // تشخیص خودکار فید RSS
    const det = await resolveFeed(url);
    let detected: "rss" | "scrape" = det.mode;

    if (det.mode === "scrape") {
      // اگر RSS پیدا نشد، صفحه باید حداقل چند تیتر خبری قابل استخراج داشته باشد
      const probe = await scrapeGenericNews(url);
      if (probe.length === 0) {
        return NextResponse.json(
          {
            error:
              "از این سایت خبری استخراج نشد. مطمئن شوید آدرس درست است و سایت خبری یا فید RSS است.",
          },
          { status: 422 },
        );
      }
    }

    // شناسه یکتا برای منبع دلخواه
    let id = `c-${crypto.randomUUID().slice(0, 12)}`;
    while (existing.some((s) => s.id === id)) {
      id = `c-${crypto.randomUUID().slice(0, 12)}`;
    }

    const created = await dataStore.addSource({
      id,
      name,
      url,
      feedUrl: det.feedUrl,
      kind: "custom",
      enabled: true,
    });

    return NextResponse.json({
      source: toSourceDTO(created),
      detected,
      message:
        detected === "rss"
          ? "فید RSS شناسایی شد و منبع اضافه شد."
          : "RSS پیدا نشد؛ منبع با اسکرپ صفحه بررسی می‌شود.",
    });
  } catch (err) {
    console.error("POST /api/sources failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "خطا در افزودن منبع جدید",
      },
      { status: 500 },
    );
  }
}
