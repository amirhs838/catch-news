import { NextRequest, NextResponse } from "next/server";
import { dataStore } from "@/lib/data-store";
import { serializeNewsItem } from "@/lib/telegram";
import { toSourceDTO } from "@/lib/types";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") ?? "all";
    const q = (searchParams.get("q") ?? "").trim();
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") ?? "100", 10) || 100, 1),
      200,
    );

    const validStatus =
      status === "unsent" || status === "sent" ? status : "all";

    const items = await dataStore.listNews({ status: validStatus, limit });

    const counts = await dataStore.getNewsCounts();
    const total = counts.total;
    const unsent = counts.unsent;

    // نام منبع‌ها برای نمایش (سایت‌های دلخواه هم پوشش داده می‌شوند)
    const sources = await dataStore.listSources();
    const nameById = new Map(sources.map((s) => [s.id, s.name] as const));

    let dtos = items.map((i) =>
      serializeNewsItem(
        i,
        nameById.get(i.source) ?? (i.sourceName || undefined),
      ),
    );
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

    return NextResponse.json({
      items: dtos,
      total,
      unsent,
      sources: sources.map(toSourceDTO),
    });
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
    await dataStore.clearNews();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/news failed:", err);
    return NextResponse.json(
      { error: "خطا در پاک کردن اخبار" },
      { status: 500 },
    );
  }
}
