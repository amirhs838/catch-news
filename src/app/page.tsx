"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "next-themes";
import {
  Radar,
  RefreshCw,
  Send,
  LoaderCircle,
  Moon,
  Sun,
  Trash2,
  Rss,
  Timer,
} from "lucide-react";
import { SettingsPanel } from "@/components/news/settings-panel";
import {
  NewsList,
  StatusFilter,
} from "@/components/news/news-list";
import {
  FetchResponse,
  NewsItemDTO,
  SendResponse,
  SettingsDTO,
  SourceDTO,
} from "@/lib/types";

const AUTO_CHECK_INTERVAL_MS = 180000; // هر ۳ دقیقه

export default function Home() {
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const [mounted, setMounted] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [autoCheck, setAutoCheck] = useState(false);
  const [lastCheck, setLastCheck] = useState<Date | null>(null);

  const [items, setItems] = useState<NewsItemDTO[]>([]);
  const [sources, setSources] = useState<SourceDTO[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unsentCount, setUnsentCount] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const fetchNewsRef = useRef<(silent?: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    setMounted(true);
  }, []);

  const applyNewsData = (
    data: { items?: NewsItemDTO[]; total?: number; unsent?: number; sources?: SourceDTO[] },
  ) => {
    setItems(data.items ?? []);
    setTotalCount(data.total ?? 0);
    setUnsentCount(data.unsent ?? 0);
    if (data.sources) setSources(data.sources);
  };

  const loadNews = useCallback(
    async (filter: StatusFilter = statusFilter) => {
      try {
        const res = await fetch(`/api/news?status=${filter}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as {
          items?: NewsItemDTO[];
          total?: number;
          unsent?: number;
          sources?: SourceDTO[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");
        applyNewsData(data);
      } catch (err) {
        toast({
          variant: "destructive",
          title: "خطا در دریافت فهرست اخبار",
          description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
        });
      }
    },
    [statusFilter],
  );

  const fetchNews = useCallback(
    async (silent = false) => {
      setFetching(true);
      try {
        const res = await fetch("/api/news/fetch", { method: "POST" });
        const data = (await res.json()) as FetchResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? "خطای نامشخص");
        }

        const addedCount = data.newItems.length;
        const failedSources = data.stats.filter((s) => s.error);
        const sentCount = data.telegram.sent;

        if (!silent) {
          if (addedCount > 0) {
            const parts: string[] = [`${
              addedCount === 1 ? "۱ خبر جدید" : `${addedCount} خبر جدید`
            } با کلمات کلیدی شما مطابقت داشت.`];
            if (sentCount > 0) parts.push(`${sentCount} خبر به تلگرام ارسال شد.`);
            toast({
              title: "بررسی اخبار کامل شد",
              description: parts.join(" "),
            });
          } else {
            toast({
              title: "خبر جدیدی یافت نشد",
              description: failedSources.length
                ? `برخی منابع با خطا مواجه شدند: ${failedSources
                    .map((s) => s.source)
                    .join("، ")}`
                : "مطابق آخرین اخبار منابع فعال، خبر تازه‌ای با کلمات کلیدی شما پیدا نشد.",
            });
          }
          if (data.telegram.error && addedCount > 0) {
            toast({
              variant: "destructive",
              title: "خطا در ارسال خودکار تلگرام",
              description: data.telegram.error,
            });
          }
        }

        setLastCheck(new Date());
        await loadNews();
      } catch (err) {
        if (!silent) {
          toast({
            variant: "destructive",
            title: "بررسی اخبار ناموفق بود",
            description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
          });
        }
      } finally {
        setFetching(false);
      }
    },
    [loadNews],
  );

  fetchNewsRef.current = fetchNews;

  // بارگذاری اولیه فهرست اخبار
  useEffect(() => {
    let active = true;
    (async () => {
      setListLoading(true);
      try {
        const res = await fetch("/api/news?status=all", { cache: "no-store" });
        const data = (await res.json()) as {
          items?: NewsItemDTO[];
          total?: number;
          unsent?: number;
          sources?: SourceDTO[];
        };
        if (!active) return;
        applyNewsData(data);
      } catch {
        /* در بارگذاری اولیه خطا را بی‌صدا رد می‌کنیم */
      } finally {
        if (active) setListLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // بررسی خودکار دوره‌ای
  useEffect(() => {
    if (!autoCheck) return;
    const id = setInterval(() => {
      fetchNewsRef.current?.(true).then(() => {
        if (fetchNewsRef.current) {
          /* تازه‌سازی در fetchNews انجام می‌شود */
        }
      });
    }, AUTO_CHECK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoCheck]);

  const handleStatusFilterChange = (f: StatusFilter) => {
    setStatusFilter(f);
    setListLoading(true);
    loadNews(f).finally(() => setListLoading(false));
  };

  const handleSendAll = async () => {
    if (unsentCount === 0) {
      toast({
        title: "خبری برای ارسال نیست",
        description: "همه اخبار قبلاً به تلگرام ارسال شده‌اند.",
      });
      return;
    }
    setSendingAll(true);
    try {
      const res = await fetch("/api/telegram/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const data = (await res.json()) as SendResponse & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");

      if (data.sentCount > 0) {
        toast({
          title: "ارسال به تلگرام کامل شد",
          description:
            data.failCount > 0
              ? `${data.sentCount} خبر ارسال شد و ${data.failCount} مورد ناموفق بود.`
              : `${data.sentCount} خبر به تلگرام ارسال شد.`,
        });
      } else if (data.results.length === 0) {
        toast({ title: "خبری برای ارسال نیست" });
      } else {
        toast({
          variant: "destructive",
          title: "ارسال ناموفق",
          description:
            data.results[0]?.error ?? "هیچ خبری به تلگرام ارسال نشد.",
        });
      }
      await loadNews();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "خطا در ارسال به تلگرام",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setSendingAll(false);
    }
  };

  const handleSendItem = async (item: NewsItemDTO) => {
    setSendingId(item.id);
    try {
      const res = await fetch("/api/telegram/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [item.id] }),
      });
      const data = (await res.json()) as SendResponse & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");

      const first = data.results[0];
      if (first?.ok) {
        toast({
          title: "خبر به تلگرام ارسال شد",
          description: "پیام را در گفتگوی ربات بررسی کنید.",
        });
      } else {
        toast({
          variant: "destructive",
          title: "ارسال ناموفق",
          description: first?.error ?? "دوباره تلاش کنید.",
        });
      }
      await loadNews();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "خطا در ارسال خبر",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setSendingId(null);
    }
  };

  const handleClearArchive = async () => {
    setClearing(true);
    try {
      const res = await fetch("/api/news", { method: "DELETE" });
      if (!res.ok) throw new Error("خطای نامشخص");
      toast({ title: "فهرست اخبار پاک شد" });
      await loadNews();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "خطا در پاک کردن فهرست",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setClearing(false);
    }
  };

  const handleSettingsSaved = (_settings: SettingsDTO) => {
    // پس از ذخیره تنظیمات، پیشنهاد می‌کنیم یک بررسی انجام شود
  };

  // بعد از افزودن/حذف/تغییر منبع‌ها، فهرست اخبار و فیلترها تازه می‌شود
  const handleSourcesChanged = () => {
    void loadNews();
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* هدر */}
      <header className="border-b bg-card/50 backdrop-blur supports-[backdrop-filter]:bg-card/60 sticky top-0 z-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-xl bg-primary text-primary-foreground p-2.5 shadow-sm">
              <Radar className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold truncate">
                دیده‌بان خبر
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground truncate">
                پایش خودکار اخبار با کلیدواژه دلخواه و ارسال به ربات تلگرام
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label="تغییر تم روشن و تاریک"
          >
            {mounted && theme === "dark" ? (
              <Sun className="h-5 w-5" />
            ) : (
              <Moon className="h-5 w-5" />
            )}
          </Button>
        </div>
      </header>

      {/* بدنه */}
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* نوار اقدامات */}
        <section
          aria-label="اقدامات"
          className="rounded-xl border bg-card p-4 sm:p-5 shadow-sm"
          data-testid="action-bar"
        >
          <div className="flex flex-col lg:flex-row lg:items-center gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={() => fetchNews(false)}
                disabled={fetching}
                size="lg"
                data-testid="fetch-news"
              >
                {fetching ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                {fetching ? "در حال بررسی منابع..." : "بررسی اخبار جدید"}
              </Button>
              <Button
                variant="outline"
                onClick={handleSendAll}
                disabled={sendingAll || fetching}
                data-testid="send-all"
              >
                {sendingAll ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                ارسال همه ارسال‌نشده‌ها
                {unsentCount > 0 && (
                  <span className="ms-1 rounded-full bg-primary text-primary-foreground text-xs px-1.5 py-0.5">
                    {unsentCount}
                  </span>
                )}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={clearing || totalCount === 0}
                    aria-label="پاک کردن فهرست اخبار"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent dir="rtl">
                  <AlertDialogHeader>
                    <AlertDialogTitle>پاک کردن فهرست اخبار؟</AlertDialogTitle>
                    <AlertDialogDescription>
                      همه {totalCount} خبر از آرشیو حذف می‌شود. تنظیمات شما حفظ
                      می‌شود. این عملیات قابل بازگشت نیست.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="gap-2">
                    <AlertDialogCancel>انصراف</AlertDialogCancel>
                    <AlertDialogAction onClick={handleClearArchive}>
                      بله، پاک کن
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>

            <Separator className="lg:hidden" />

            <div className="flex items-center justify-between gap-3 lg:ms-auto lg:justify-end">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Timer className="h-4 w-4" />
                {lastCheck
                  ? `آخرین بررسی: ${new Intl.DateTimeFormat("fa-IR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(lastCheck)}`
                  : "هنوز بررسی انجام نشده"}
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="auto-check"
                  checked={autoCheck}
                  onCheckedChange={setAutoCheck}
                  aria-label="بررسی خودکار هر سه دقیقه"
                />
                <Label htmlFor="auto-check" className="cursor-pointer text-sm">
                  بررسی خودکار هر ۳ دقیقه
                </Label>
              </div>
            </div>
          </div>
        </section>

        {/* تنظیمات و اخبار */}
        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-6 items-start">
          <SettingsPanel
            onSaved={handleSettingsSaved}
            onSourcesChanged={handleSourcesChanged}
          />
          <NewsList
            items={items}
            loading={listLoading}
            statusFilter={statusFilter}
            onStatusFilterChange={handleStatusFilterChange}
            unsentCount={unsentCount}
            totalCount={totalCount}
            sendingId={sendingId}
            onSendItem={handleSendItem}
            sources={sources}
          />
        </div>

        {/* راهنمای کوتاه */}
        <section
          aria-label="راهنما"
          className="rounded-xl border border-dashed p-4 sm:p-5 bg-muted/30"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold mb-2">
            <Rss className="h-4 w-4" />
            چطور کار می‌کند؟
          </h2>
          <ol className="text-sm text-muted-foreground leading-7 list-decimal list-inside space-y-1">
            <li>کلمات کلیدی مورد نظر را اضافه و ذخیره کنید (مثلاً نفت، گاز، پتروشیمی).</li>
            <li>
              سایت‌های خبری دلخواه خود را در بخش «سایت‌های خبری» اضافه کنید؛ ایسنا،
              ایرنا و شانا به‌صورت پیش‌فرض فعال هستند.
            </li>
            <li>
              توکن ربات تلگرام را از @BotFather بگیرید و شناسه گفتگو را وارد کنید؛
              با «پیام آزمایشی» درستی اتصال را بررسی کنید.
            </li>
            <li>
              با دکمه «بررسی اخبار جدید» یا فعال‌کردن بررسی خودکار، اخبار منطبق
              جمع‌آوری و ذخیره می‌شود؛ بررسی دوره‌ای سروری هم هر ۱۰ دقیقه اجرا می‌شود.
            </li>
            <li>
              با «ارسال خودکار» یا دکمه ارسال، اخبار به گفتگوی ربات تلگرام شما
              فرستاده می‌شود.
            </li>
          </ol>
        </section>
      </main>

      {/* فوتر چسبیده به پایین */}
      <footer className="mt-auto border-t bg-card/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pb-[max(1rem,env(safe-area-inset-bottom))]">
          <span>دیده‌بان خبر — پایش هوشمند اخبار داخلی</span>
          <span>ایسنا | ایرنا | شانا + سایت‌های دلخواه شما</span>
        </div>
      </footer>
    </div>
  );
}
