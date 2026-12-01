import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { serializeNewsItem } from "@/lib/telegram";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") ?? "all";
    const source = searchParams.get("source") ?? "all";
    const q = (searchParams.get("q") ?? "").trim();
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") ?? "100", 10) || 100, 1),
      200,
    );

    const where: {
      sent?: boolean;
      source?: string;
      OR?: { title: { contains: string } }[] | { keywords: { contains: string } }[];
    } = {};

    if (status === "unsent") where.sent = false;
    if (status === "sent") where.sent = true;
    if (["isna", "irna", "shana"].includes(source)) where.source = source;

    if (q) {
      // جستجوی ساده در عنوان؛ در صورت خالی بودن نتیجه، کلیدواژه‌ها هم بررسی می‌شوند
      where.OR = [{ title: { contains: q } }];
    }

    const items = await db.newsItem.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: limit,
    });

    const [total, unsent] = await Promise.all([
      db.newsItem.count(),
      db.newsItem.count({ where: { sent: false } }),
    ]);

    let dtos = items.map(serializeNewsItem);
    if (q) {
      const lq = q.toLowerCase();
      const byTitle = dtos.filter((d) => d.title.toLowerCase().includes(lq));
      const byKeyword = dtos.filter(
        (d) =>
          !byTitle.includes(d) &&
          d.keywords.some((k) => k.toLowerCase().includes(lq)),
      );
      dtos = [...byTitle, ...byKeyword];
    }

    return NextResponse.json({ items: dtos, total, unsent });
  } catch (err) {
    console.error("GET /api/news failed:", err);
    return NextResponse.json(
      { error: "خطا در خواندن فهرست اخبار" },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  try {
    await db.newsItem.deleteMany({});
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/news failed:", err);
    return NextResponse.json(
      { error: "خطا در پاک کردن اخبار" },
      { status: 500 },
    );
  }
}
