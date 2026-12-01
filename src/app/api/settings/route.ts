import { NextRequest, NextResponse } from "next/server";
import { dataStore } from "@/lib/data-store";
import { SettingsDTO } from "@/lib/types";

const MAX_KEYWORDS = 20;
const MAX_KEYWORD_LENGTH = 60;

function toSettingsDTO(s: {
  keywords: string;
  telegramToken: string | null;
  telegramChatId: string | null;
  autoSend: boolean;
}): SettingsDTO {
  let keywords: string[] = [];
  try {
    const k = JSON.parse(s.keywords);
    if (Array.isArray(k)) keywords = k.filter((x) => typeof x === "string");
  } catch {
    keywords = [];
  }

  return {
    keywords,
    telegramChatId: s.telegramChatId,
    hasToken: !!s.telegramToken,
    tokenHint: s.telegramToken ? `••••${s.telegramToken.slice(-4)}` : null,
    autoSend: s.autoSend,
  };
}

export async function GET() {
  try {
    const s = await dataStore.getSettings();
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
      telegramToken?: unknown;
      telegramChatId?: unknown;
      autoSend?: unknown;
    };

    const patch: {
      keywords?: string;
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
      patch.keywords = JSON.stringify(cleaned);
    }

    // توکن: undefined یعنی بدون تغییر، رشته خالی یعنی حذف
    if (body.telegramToken !== undefined) {
      if (typeof body.telegramToken === "string") {
        const t = body.telegramToken.trim();
        patch.telegramToken = t.length > 0 ? t : null;
      }
    }

    if (body.telegramChatId !== undefined) {
      if (typeof body.telegramChatId === "string") {
        const c = body.telegramChatId.trim();
        patch.telegramChatId = c.length > 0 ? c : null;
      }
    }

    if (body.autoSend !== undefined) {
      patch.autoSend = Boolean(body.autoSend);
    }

    const updated = await dataStore.updateSettings(patch);
    return NextResponse.json(toSettingsDTO(updated));
  } catch (err) {
    console.error("PUT /api/settings failed:", err);
    return NextResponse.json(
      { error: "خطا در ذخیره تنظیمات" },
      { status: 500 },
    );
  }
}
