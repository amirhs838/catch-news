"use client";

import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Settings,
  Save,
  Send,
  LoaderCircle,
  KeyRound,
  Bot,
  Plus,
  Trash2,
  Globe,
} from "lucide-react";
import { KeywordInput } from "@/components/news/keyword-input";
import { SettingsDTO, SourceDTO } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";

interface SettingsPanelProps {
  onSaved: (settings: SettingsDTO) => void;
  /** بعد از افزودن/حذف/تغییر منبع‌ها صدا زده می‌شود */
  onSourcesChanged?: () => void;
}

export function SettingsPanel({ onSaved, onSourcesChanged }: SettingsPanelProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [keywords, setKeywords] = useState<string[]>([]);
  const [tokenInput, setTokenInput] = useState("");
  const [chatIdInput, setChatIdInput] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [tokenHint, setTokenHint] = useState<string | null>(null);
  const [savedChatId, setSavedChatId] = useState<string | null>(null);
  const [autoSend, setAutoSend] = useState(false);

  // منابع خبری
  const [sources, setSources] = useState<SourceDTO[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [addingSource, setAddingSource] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as SettingsDTO;
        if (!active) return;
        setKeywords(data.keywords);
        setHasToken(data.hasToken);
        setTokenHint(data.tokenHint);
        setSavedChatId(data.telegramChatId);
        setChatIdInput(data.telegramChatId ?? "");
        setAutoSend(data.autoSend);
      } catch {
        if (active) {
          toast({
            variant: "destructive",
            title: "خطا در دریافت تنظیمات",
            description: "تنظیمات فعلی بارگذاری نشد.",
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadSources = async (silent = false) => {
    try {
      const res = await fetch("/api/sources", { cache: "no-store" });
      const data = (await res.json()) as { sources?: SourceDTO[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");
      setSources(data.sources ?? []);
    } catch (err) {
      if (!silent) {
        toast({
          variant: "destructive",
          title: "خطا در دریافت منابع",
          description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
        });
      }
    } finally {
      setSourcesLoading(false);
    }
  };

  useEffect(() => {
    loadSources();
  }, []);

  const handleToggleSource = async (source: SourceDTO) => {
    setTogglingId(source.id);
    const prev = sources;
    // به‌روزرسانی خوش‌بینانه
    setSources((list) =>
      list.map((s) => (s.id === source.id ? { ...s, enabled: !s.enabled } : s)),
    );
    try {
      const res = await fetch(`/api/sources/${source.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !source.enabled }),
      });
      const data = (await res.json()) as { source?: SourceDTO; error?: string };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");
      onSourcesChanged?.();
    } catch (err) {
      setSources(prev);
      toast({
        variant: "destructive",
        title: "تغییر وضعیت منبع ناموفق بود",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteSource = async (source: SourceDTO) => {
    setDeletingId(source.id);
    try {
      const res = await fetch(`/api/sources/${source.id}`, { method: "DELETE" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");
      setSources((list) => list.filter((s) => s.id !== source.id));
      toast({ title: `منبع «${source.name}» حذف شد` });
      onSourcesChanged?.();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "حذف منبع ناموفق بود",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddSource = async () => {
    const name = newSourceName.trim();
    const url = newSourceUrl.trim();
    if (!name || !url) return;

    setAddingSource(true);
    try {
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url }),
      });
      const data = (await res.json()) as {
        source?: SourceDTO;
        detected?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "خطای نامشخص");

      if (data.source) {
        setSources((list) => [...list, data.source as SourceDTO]);
      }
      setNewSourceName("");
      setNewSourceUrl("");
      toast({
        title: `منبع «${name}» اضافه شد`,
        description: data.message ?? undefined,
      });
      onSourcesChanged?.();
    } catch (err) {
      toast({
        variant: "destructive",
        title: "افزودن منبع ناموفق بود",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setAddingSource(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        keywords,
        autoSend,
        telegramChatId: chatIdInput.trim(),
      };
      // توکن فقط در صورتی ارسال می‌شود که کاربر مقدار جدیدی وارد کرده باشد
      if (tokenInput.trim().length > 0) {
        payload.telegramToken = tokenInput.trim();
      }

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as SettingsDTO & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "خطای نامشخص");
      }
      setHasToken(data.hasToken);
      setTokenHint(data.tokenHint);
      setSavedChatId(data.telegramChatId);
      setTokenInput("");
      setChatIdInput(data.telegramChatId ?? "");
      setAutoSend(data.autoSend);
      toast({
        title: "تنظیمات ذخیره شد",
        description: `${data.keywords.length} کلمه کلیدی ثبت شد.`,
      });
      onSaved(data);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "خطا در ذخیره تنظیمات",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestTelegram = async () => {
    // اگر کاربر توکن جدید وارد کرده، اول ذخیره می‌کنیم
    if (tokenInput.trim().length > 0 || chatIdInput.trim() !== (savedChatId ?? "")) {
      await handleSave();
    }
    setTesting(true);
    try {
      const res = await fetch("/api/telegram/test", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "خطای نامشخص");
      }
      toast({
        title: "پیام آزمایشی ارسال شد",
        description: "پیام را در گفتگوی ربات تلگرام بررسی کنید.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "ارسال آزمایشی ناموفق",
        description: err instanceof Error ? err.message : "دوباره تلاش کنید.",
      });
    } finally {
      setTesting(false);
    }
  };

  const enabledCount = sources.filter((s) => s.enabled).length;

  return (
    <Card className="shadow-sm" data-testid="settings-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Settings className="h-5 w-5" />
          تنظیمات پایش
        </CardTitle>
        <CardDescription>
          کلمات کلیدی، سایت‌های خبری و ربات تلگرام را پیکربندی کنید.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <>
            <section aria-label="کلمات کلیدی" className="space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold">کلمات کلیدی</h3>
              </div>
              <KeywordInput keywords={keywords} onChange={setKeywords} />
            </section>

            <Separator />

            <section aria-label="منابع خبری" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <h3 className="text-sm font-semibold">سایت‌های خبری</h3>
                </div>
                {!sourcesLoading && sources.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {enabledCount} فعال از {sources.length}
                  </span>
                )}
              </div>

              <p className="text-xs text-muted-foreground leading-5">
                سایت‌های دلخواه خود را اضافه کنید؛ اگر سایت فید RSS داشته باشد
                خودکار شناسایی می‌شود وگرنه صفحه آن اسکرپ می‌شود.
              </p>

              {sourcesLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (
                <div
                  className="space-y-2 max-h-72 overflow-y-auto pe-1"
                  data-testid="sources-list"
                >
                  {sources.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center gap-2 rounded-lg border p-2.5 transition-opacity"
                      style={{ opacity: s.enabled ? 1 : 0.65 }}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium truncate">
                            {s.name}
                          </span>
                          {s.kind === "custom" && (
                            <Badge
                              variant="secondary"
                              className="text-[10px] font-normal shrink-0"
                            >
                              دلخواه
                            </Badge>
                          )}
                        </div>
                        <div
                          dir="ltr"
                          className="truncate text-[11px] text-muted-foreground text-start"
                        >
                          {s.feedUrl || s.url}
                        </div>
                      </div>
                      {s.kind === "custom" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={() => handleDeleteSource(s)}
                          disabled={deletingId === s.id}
                          aria-label={`حذف منبع ${s.name}`}
                          data-testid={`delete-source-${s.id}`}
                        >
                          {deletingId === s.id ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4 text-destructive" />
                          )}
                        </Button>
                      )}
                      <Switch
                        checked={s.enabled}
                        onCheckedChange={() => handleToggleSource(s)}
                        disabled={togglingId === s.id}
                        aria-label={`فعال‌سازی منبع ${s.name}`}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* افزودن منبع دلخواه */}
              <div className="space-y-2.5 rounded-lg border border-dashed p-3">
                <Label htmlFor="source-name">افزودن سایت دلخواه</Label>
                <Input
                  id="source-name"
                  placeholder="نام منبع (مثلاً مهر، خبرآنلاین، دیجیاتو)"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  maxLength={60}
                  data-testid="new-source-name"
                />
                <Input
                  dir="ltr"
                  placeholder="https://www.example.com یا آدرس فید RSS"
                  value={newSourceUrl}
                  onChange={(e) => setNewSourceUrl(e.target.value)}
                  inputMode="url"
                  data-testid="new-source-url"
                  className="text-start"
                />
                <Button
                  size="sm"
                  className="w-full"
                  onClick={handleAddSource}
                  disabled={addingSource || !newSourceName.trim() || !newSourceUrl.trim()}
                  data-testid="add-source"
                >
                  {addingSource ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  افزودن منبع
                </Button>
              </div>
            </section>

            <Separator />

            <section aria-label="تنظیمات تلگرام" className="space-y-3">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold">ربات تلگرام</h3>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tg-token">
                  توکن ربات
                  {hasToken && tokenHint && (
                    <span className="ms-2 text-xs text-muted-foreground">
                      (ذخیره‌شده: {tokenHint})
                    </span>
                  )}
                </Label>
                <Input
                  id="tg-token"
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={
                    hasToken
                      ? "برای تغییر توکن جدید را وارد کنید"
                      : "مثلاً 1234567890:AAH3s... از @BotFather"
                  }
                  dir="ltr"
                  autoComplete="off"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tg-chat-id">شناسه گفتگو (Chat ID)</Label>
                <Input
                  id="tg-chat-id"
                  value={chatIdInput}
                  onChange={(e) => setChatIdInput(e.target.value)}
                  placeholder="مثلاً 123456789 یا @channelusername"
                  dir="ltr"
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">
                  شناسه عددی خود را می‌توانید از ربات @userinfobot بگیرید.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="auto-send" className="cursor-pointer">
                    ارسال خودکار
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    اخبار جدید بلافاصله بعد از هر بررسی به تلگرام ارسال شود.
                  </p>
                </div>
                <Switch
                  id="auto-send"
                  checked={autoSend}
                  onCheckedChange={setAutoSend}
                />
              </div>

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleTestTelegram}
                disabled={testing || saving}
              >
                {testing ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                ارسال پیام آزمایشی به تلگرام
              </Button>
            </section>

            <Separator />

            <Button
              type="button"
              className="w-full"
              onClick={handleSave}
              disabled={saving || loading}
              data-testid="save-settings"
            >
              {saving ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              ذخیره تنظیمات
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
