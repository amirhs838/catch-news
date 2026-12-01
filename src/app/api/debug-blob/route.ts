import { NextResponse } from "next/server";
import { activeBackendName } from "@/lib/data-store";

export const maxDuration = 60;

// Endpoint موقت برای عیب‌یابی Blob (پس از رفع مشکل حذف می‌شود)
export async function GET() {
  if (activeBackendName() !== "blob") {
    return NextResponse.json({ backend: "prisma", note: "not blob env" });
  }
  try {
    const { list } = await import("@vercel/blob");
    const listing = await list({ prefix: "state/", limit: 100 });
    const pathnames = listing.blobs.map((b) => ({
      pathname: b.pathname,
      uploadedAt: b.uploadedAt,
      size: b.size,
    }));

    let newestContent: unknown = null;
    if (listing.blobs.length > 0) {
      const { get } = await import("@vercel/blob");
      const newest = listing.blobs[listing.blobs.length - 1];
      const res = await get(newest.url, { access: "public" });
      if (res?.body) {
        const text = await new Response(res.body).text();
        try {
          const parsed = JSON.parse(text) as {
            settings?: { keywords?: string; autoSend?: boolean };
          };
          newestContent = {
            pathname: newest.pathname,
            settings: parsed.settings,
            newsCount: (parsed as { news?: unknown[] }).news?.length,
          };
        } catch {
          newestContent = { raw: text.slice(0, 200) };
        }
      }
    }

    return NextResponse.json({
      backend: "blob",
      count: listing.blobs.length,
      pathnames,
      newestContent,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
