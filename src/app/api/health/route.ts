import { NextResponse } from "next/server";
import { activeBackendName } from "@/lib/data-store";

export async function GET() {
  return NextResponse.json({
    ok: true,
    backend: activeBackendName(),
    time: new Date().toISOString(),
  });
}
