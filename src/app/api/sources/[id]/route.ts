import { NextRequest, NextResponse } from "next/server";
import { dataStore } from "@/lib/data-store";
import { toSourceDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

/** فعال/غیرفعال کردن یک منبع */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { error: "مقدار enabled باید true یا false باشد" },
        { status: 400 },
      );
    }

    const updated = await dataStore.updateSource(id, {
      enabled: body.enabled,
    });
    if (!updated) {
      return NextResponse.json(
        { error: "منبع مورد نظر یافت نشد" },
        { status: 404 },
      );
    }

    return NextResponse.json({ source: toSourceDTO(updated) });
  } catch (err) {
    console.error("PATCH /api/sources/[id] failed:", err);
    return NextResponse.json(
      { error: "خطا در تغییر وضعیت منبع" },
      { status: 500 },
    );
  }
}

/** حذف منبع دلخواه (منابع پیش‌فرض قابل حذف نیستند) */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const rows = await dataStore.listSources();
    const row = rows.find((s) => s.id === id);
    if (!row) {
      return NextResponse.json(
        { error: "منبع مورد نظر یافت نشد" },
        { status: 404 },
      );
    }
    if (row.kind === "builtin") {
      return NextResponse.json(
        {
          error:
            "منبع پیش‌فرض قابل حذف نیست؛ می‌توانید آن را غیرفعال کنید.",
        },
        { status: 400 },
      );
    }

    const ok = await dataStore.deleteSource(id);
    if (!ok) {
      return NextResponse.json(
        { error: "منبع مورد نظر یافت نشد" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/sources/[id] failed:", err);
    return NextResponse.json(
      { error: "خطا در حذف منبع" },
      { status: 500 },
    );
  }
}
