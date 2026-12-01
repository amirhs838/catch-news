"use client";

import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Inbox } from "lucide-react";
import { NewsCard } from "@/components/news/news-card";
import { NewsItemDTO, SourceDTO } from "@/lib/types";

export type StatusFilter = "all" | "unsent" | "sent";

interface NewsListProps {
  items: NewsItemDTO[];
  loading: boolean;
  statusFilter: StatusFilter;
  onStatusFilterChange: (f: StatusFilter) => void;
  unsentCount: number;
  totalCount: number;
  sendingId: string | null;
  onSendItem: (item: NewsItemDTO) => void;
  sources: SourceDTO[];
}

export function NewsList({
  items,
  loading,
  statusFilter,
  onStatusFilterChange,
  unsentCount,
  totalCount,
  sendingId,
  onSendItem,
  sources,
}: NewsListProps) {
  const [sourceFilter, setSourceFilter] = useState<string>("all");

  // گزینه‌های فیلتر منبع: منبع‌های ثبت‌شده + منبع‌هایی که در اخبار موجودند ولی حذف شده‌اند
  const sourceOptions = useMemo(() => {
    const known = new Map(
      sources.map((s) => [s.id, s.name] as const),
    );
    const options = sources.map((s) => ({ id: s.id, name: s.name }));
    const extras = new Map<string, string>();
    for (const item of items) {
      if (!known.has(item.source) && !extras.has(item.source)) {
        extras.set(item.source, item.sourceName || item.source);
      }
    }
    for (const [id, name] of extras) options.push({ id, name });
    return options;
  }, [sources, items]);

  const visibleItems = useMemo(
    () =>
      sourceFilter === "all"
        ? items
        : items.filter((i) => i.source === sourceFilter),
    [items, sourceFilter],
  );

  return (
    <section
      aria-label="فهرست اخبار"
      className="space-y-4"
      data-testid="news-list"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          اخبار یافت‌شده
          <span className="ms-2 text-sm font-normal text-muted-foreground">
            {totalCount} خبر
            {unsentCount > 0 && ` | ${unsentCount} در انتظار ارسال`}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger
              className="w-[150px] h-9"
              aria-label="فیلتر بر اساس منبع"
            >
              <SelectValue placeholder="همه منبع‌ها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه منبع‌ها</SelectItem>
              {sourceOptions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Tabs
            value={statusFilter}
            onValueChange={(v) => onStatusFilterChange(v as StatusFilter)}
          >
            <TabsList>
              <TabsTrigger value="all">همه</TabsTrigger>
              <TabsTrigger value="unsent">ارسال‌نشده</TabsTrigger>
              <TabsTrigger value="sent">ارسال‌شده</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4 flex gap-4">
                <Skeleton className="h-24 w-28 sm:w-36 rounded-md" />
                <div className="flex-1 space-y-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <Card>
          <CardContent className="py-14 flex flex-col items-center gap-3 text-center">
            <div className="rounded-full bg-muted p-4">
              <Inbox className="h-7 w-7 text-muted-foreground" />
            </div>
            <p className="font-medium">خبری یافت نشد</p>
            <p className="text-sm text-muted-foreground max-w-md leading-6">
              {sourceFilter !== "all"
                ? "از این منبع هنوز خبری ثبت نشده است."
                : statusFilter === "unsent"
                  ? "همه اخبار به تلگرام ارسال شده‌اند."
                  : statusFilter === "sent"
                    ? "هنوز خبری به تلگرام ارسال نشده است."
                    : "با دکمه «بررسی اخبار جدید» آخرین اخبار را از سایت‌های فعال بگیرید. مطمئن شوید کلمات کلیدی و سایت‌های مورد نظر ذخیره شده‌اند."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => (
            <NewsCard
              key={item.id}
              item={item}
              onSend={onSendItem}
              sending={sendingId === item.id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
