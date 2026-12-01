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
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Settings,
  Save,
  Send,
  LoaderCircle,
  KeyRound,
  Bot,
} from "lucide-react";
import { KeywordInput } from "@/components/news/keyword-input";
import { ALL_SOURCES, SettingsDTO, SOURCE_META, SourceId } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";

interface SettingsPanelProps {
  onSaved: (settings: SettingsDTO) => void;
}

export function SettingsPanel({ onSaved }: SettingsPanelProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [keywords, setKeywords] = useState<string[]>([]);
  const [sources, setSources] = useState<SourceId[]>([...ALL_SOURCES]);
  const [tokenInput, setTokenInput] = useState("");
  const [chatIdInput, setChatIdInput] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [tokenHint, setTokenHint] = useState<string | null>(null);
  const [savedChatId, setSavedChatId] = useState<string | null>(null);
  const [autoSend, setAutoSend] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) throw new Error("failed");
        const data = (await res.json()) as SettingsDTO;
        if (!active) return;
        setKeywords(data.keywords);
        setSources(data.sources);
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

  const toggleSource = (s: SourceId) => {
    setSources((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    );
  };

  const handleSave = async () => {
    if (sources.length === 0) {
      toast({
        variant: "destructive",
        title: "منبع خبری انتخاب نشده",
        description: "حداقل یکی از منابع ایسنا، ایرنا یا شانا را انتخاب کنید.",
      });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        keywords,
        sources,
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
        description: `${data.keywords.length} کلمه کلیدی و ${data.sources.length} منبع خبری فعال است.`,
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

  return (
    <Card className="shadow-sm" data-testid="settings-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Settings className="h-5 w-5" />
          تنظیمات پایش
        </CardTitle>
        <CardDescription>
          کلمات کلیدی، منابع خبری و ربات تلگرام را پیکربندی کنید.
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
              <h3 className="text-sm font-semibold">منابع خبری</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {ALL_SOURCES.map((s) => (
                  <label
                    key={s}
                    className="flex items-center gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors hover:bg-accent has-[button[data-state=checked]]:border-primary/60"
                  >
                    <Checkbox
                      checked={sources.includes(s)}
                      onCheckedChange={() => toggleSource(s)}
                      aria-label={`فعال‌سازی منبع ${SOURCE_META[s].name}`}
                    />
                    <span className="text-sm font-medium">
                      {SOURCE_META[s].name}
                    </span>
                    <span
                      className={`ms-auto inline-block h-2 w-2 rounded-full ${
                        s === "isna"
                          ? "bg-amber-500"
                          : s === "irna"
                            ? "bg-rose-500"
                            : "bg-emerald-500"
                      }`}
                      aria-hidden="true"
                    />
                  </label>
                ))}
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
