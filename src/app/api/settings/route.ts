import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ALL_SOURCES, SettingsDTO, SourceId } from "@/lib/types";

const SETTINGS_ID = "singleton";
const MAX_KEYWORDS = 20;
const MAX_KEYWORD_LENGTH = 60;

async function getOrCreateSettings() {
  const existing = await db.settings.findUnique({ where: { id: SETTINGS_ID } });
  if (existing) return existing;
  return db.settings.create({ data: { id: SETTINGS_ID } });
}

function toSettingsDTO(s: {
  keywords: string;
  sources: string;
  telegramToken: string | null;
  telegramChatId: string | null;
  autoSend: boolean;
}): SettingsDTO {
  let keywords: string[] = [];
  let sources: SourceId[] = [...ALL_SOURCES];
  try {
    const k = JSON.parse(s.keywords);
    if (Array.isArray(k)) keywords = k.filter((x) => typeof x === "string");
  } catch {
    keywords = [];
  }
  try {
    const src = JSON.parse(s.sources);
    if (Array.isArray(src)) {
      sources = src.filter(
        (x): x is SourceId => typeof x === "string" && ALL_SOURCES.includes(x as SourceId),
      );
      if (sources.length === 0) sources = [...ALL_SOURCES];
    }
  } catch {
    sources = [...ALL_SOURCES];
  }

  return {
    keywords,
    sources,
    telegramChatId: s.telegramChatId,
    hasToken: !!s.telegramToken,
    tokenHint: s.telegramToken ? `••••${s.telegramToken.slice(-4)}` : null,
    autoSend: s.autoSend,
  };
}

export async function GET() {
  try {
    const s = await getOrCreateSettings();
    return NextResponse.json(toSettingsDTO(s));
  } catch (err) {
    console.error("GET /api/settings failed:", err);
    return NextResponse.json(
      { error: "خطا در خواندن تنظیمات" },
      { status: 500 },
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      keywords?: unknown;
      sources?: unknown;
      telegramToken?: unknown;
      telegramChatId?: unknown;
      autoSend?: unknown;
    };

    const data: {
      keywords?: string;
      sources?: string;
      telegramToken?: string | null;
      telegramChatId?: string | null;
      autoSend?: boolean;
    } = {};

    if (body.keywords !== undefined) {
      if (!Array.isArray(body.keywords)) {
        return NextResponse.json(
          { error: "کلمات کلیدی باید آرایه باشند" },
          { status: 400 },
        );
      }
      const cleaned: string[] = [];
      for (const raw of body.keywords) {
        if (typeof raw !== "string") continue;
        const k = raw.trim();
        if (!k || k.length > MAX_KEYWORD_LENGTH) continue;
        if (!cleaned.includes(k)) cleaned.push(k);
        if (cleaned.length >= MAX_KEYWORDS) break;
      }
      data.keywords = JSON.stringify(cleaned);
    }

    if (body.sources !== undefined) {
      if (!Array.isArray(body.sources) || body.sources.length === 0) {
        return NextResponse.json(
          { error: "حداقل یک منبع خبری باید انتخاب شود" },
          { status: 400 },
        );
      }
      const sources = body.sources.filter(
        (x): x is SourceId =>
          typeof x === "string" && ALL_SOURCES.includes(x as SourceId),
      );
      if (sources.length === 0) {
        return NextResponse.json(
          { error: "منبع خبری نامعتبر است" },
          { status: 400 },
        );
      }
      data.sources = JSON.stringify(sources);
    }

    // توکن: undefined یعنی بدون تغییر، رشته خالی یعنی حذف
    if (body.telegramToken !== undefined) {
      if (typeof body.telegramToken === "string") {
        const t = body.telegramToken.trim();
        data.telegramToken = t.length > 0 ? t : null;
      }
    }

    if (body.telegramChatId !== undefined) {
      if (typeof body.telegramChatId === "string") {
        const c = body.telegramChatId.trim();
        data.telegramChatId = c.length > 0 ? c : null;
      }
    }

    if (body.autoSend !== undefined) {
      data.autoSend = Boolean(body.autoSend);
    }

    await getOrCreateSettings();
    const updated = await db.settings.update({
      where: { id: SETTINGS_ID },
      data,
    });

    return NextResponse.json(toSettingsDTO(updated));
  } catch (err) {
    console.error("PUT /api/settings failed:", err);
    return NextResponse.json(
      { error: "خطا در ذخیره تنظیمات" },
      { status: 500 },
    );
  }
}
