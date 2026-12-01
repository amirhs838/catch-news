import { NextResponse } from "next/server";
import { runPoll } from "@/lib/poll";

export const maxDuration = 60;

export async function POST() {
  try {
    const result = await runPoll();
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/news/fetch failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "خطا در دریافت اخبار از منابع" },
      { status: 400 },
    );
  }
}
