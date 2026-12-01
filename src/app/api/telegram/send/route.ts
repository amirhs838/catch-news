import { NextRequest, NextResponse } from "next/server";
import { dataStore } from "@/lib/data-store";
import { SendResponse, SendResultItem } from "@/lib/types";
import { buildNewsMessage, sendTelegramMessage } from "@/lib/telegram";

const SEND_DELAY_MS = 250;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      ids?: unknown;
      all?: unknown;
    };

    const settings = await dataStore.getSettings();
    if (!settings.telegramToken || !settings.telegramChatId) {
      return NextResponse.json(
        {
          error:
            "تنظیمات تلگرام کامل نیست. ابتدا توکن ربات و شناسه گفتگو را ذخیره کنید.",
        },
        { status: 400 },
      );
    }

    const token = settings.telegramToken;
    const chatId = settings.telegramChatId;

    let items;
    if (Array.isArray(body.ids) && body.ids.length > 0) {
      const ids = body.ids.filter((x): x is string => typeof x === "string");
      items = await dataStore.listNews({ ids, limit: 100 });
    } else {
      items = await dataStore.listNews({ status: "unsent", limit: 50 });
    }

    if (items.length === 0) {
      const res: SendResponse = {
        ok: true,
        sentCount: 0,
        failCount: 0,
        results: [],
      };
      return NextResponse.json(res);
    }

    const results: SendResultItem[] = [];
    const sentIds: string[] = [];

    // نام منبع‌ها برای پیام تلگرام (شامل سایت‌های دلخواه)
    const sources = await dataStore.listSources();
    const nameById = new Map(sources.map((s) => [s.id, s.name] as const));

    for (const item of items) {
      const message = buildNewsMessage({
        title: item.title,
        source: item.source as "isna" | "irna" | "shana",
        sourceName: nameById.get(item.source) ?? null,
        category: item.category,
        keywords: item.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
        summary: item.summary,
        link: item.link,
      });
      const result = await sendTelegramMessage(token, chatId, message);
      results.push({ id: item.id, title: item.title, ok: result.ok, error: result.error });
      if (result.ok) sentIds.push(item.id);
      await new Promise((r) => setTimeout(r, SEND_DELAY_MS));
    }

    await dataStore.markSent(sentIds);

    const res: SendResponse = {
      ok: true,
      sentCount: sentIds.length,
      failCount: results.length - sentIds.length,
      results,
    };
    return NextResponse.json(res);
  } catch (err) {
    console.error("POST /api/telegram/send failed:", err);
    return NextResponse.json(
      { error: "خطا در ارسال اخبار به تلگرام" },
      { status: 500 },
    );
  }
}
