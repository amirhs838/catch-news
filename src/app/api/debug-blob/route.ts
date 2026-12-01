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
    let newestUrl: string | null = null;
    let directFetch: { status: number; bodyPreview: string } | null = null;
    if (listing.blobs.length > 0) {
      const newest = listing.blobs[listing.blobs.length - 1];
      newestUrl = newest.url;

      // تلاش مستقیم با fetch خام برای مقایسه با SDK
      try {
        const raw = await fetch(newest.url, { cache: "no-store" });
        const rawText = await raw.text();
        directFetch = { status: raw.status, bodyPreview: rawText.slice(0, 150) };
      } catch (err) {
        directFetch = {
          status: -1,
          bodyPreview: err instanceof Error ? err.message : String(err),
        };
      }

      const { get } = await import("@vercel/blob");
      try {
        const res = await get(newest.url, { access: "public" });
        if (res?.body) {
          const text = await new Response(res.body).text();
          try {
            const parsed = JSON.parse(text) as {
              settings?: { keywords?: string; autoSend?: boolean };
            };
            newestContent = {
              via: "sdk",
              pathname: newest.pathname,
              settings: parsed.settings,
              newsCount: (parsed as { news?: unknown[] }).news?.length,
            };
          } catch {
            newestContent = { via: "sdk", raw: text.slice(0, 200) };
          }
        } else {
          newestContent = { via: "sdk", null: true };
        }
      } catch (err) {
        newestContent = {
          via: "sdk",
          error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        };
      }
    }

    return NextResponse.json({
      backend: "blob",
      count: listing.blobs.length,
      pathnames,
      newestUrl,
      directFetch,
      newestContent,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
