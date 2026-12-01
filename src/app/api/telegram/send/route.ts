import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { SendResponse, SendResultItem } from "@/lib/types";
import { buildNewsMessage, sendTelegramMessage } from "@/lib/telegram";

const SETTINGS_ID = "singleton";
const SEND_DELAY_MS = 350;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      ids?: unknown;
      all?: unknown;
    };

    const settings = await db.settings.findUnique({
      where: { id: SETTINGS_ID },
    });
    if (!settings?.telegramToken || !settings.telegramChatId) {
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
      items = await db.newsItem.findMany({
        where: { id: { in: ids } },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      });
    } else {
      items = await db.newsItem.findMany({
        where: { sent: false },
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        take: 50,
      });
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

    for (const item of items) {
      const message = buildNewsMessage({
        title: item.title,
        source: item.source as "isna" | "irna" | "shana",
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

    if (sentIds.length > 0) {
      await db.newsItem.updateMany({
        where: { id: { in: sentIds } },
        data: { sent: true, sentAt: new Date() },
      });
    }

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
