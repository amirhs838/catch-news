import { NextRequest, NextResponse } from "next/server";
import { runPoll } from "@/lib/poll";

export const maxDuration = 60;

/**
 * روت کرون سروری برای پایش دوره‌ای حتی وقتی داشبورد باز نیست.
 *
 * - Vercel Cron به‌طور خودکار هدر `Authorization: Bearer <CRON_SECRET>` می‌فرستد.
 * - GitHub Actions با پارامتر `?key=<CRON_SECRET>` یا همین هدر صدا می‌زند.
 * - اگر CRON_SECRET تنظیم نشده باشد (مثلاً محیط محلی) بدون احراز هویت مجاز است.
 */
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    const url = new URL(req.url);
    const key = url.searchParams.get("key");
    if (auth !== `Bearer ${secret}` && key !== secret) {
      return NextResponse.json(
        { error: "کلید کرون نامعتبر است" },
        { status: 401 },
      );
    }
  }

  try {
    const result = await runPoll();
    return NextResponse.json({ ...result, triggeredBy: "cron" });
  } catch (err) {
    console.error("POST /api/cron/poll failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "خطا در پایش اخبار" },
      { status: 400 },
    );
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
