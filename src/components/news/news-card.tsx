"use client";

import { memo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ExternalLink,
  Send,
  CheckCircle2,
  Clock,
  Tag,
} from "lucide-react";
import { NewsItemDTO, SOURCE_META, CUSTOM_SOURCE_BADGE_CLASS, SourceId } from "@/lib/types";

interface NewsCardProps {
  item: NewsItemDTO;
  onSend: (item: NewsItemDTO) => void;
  sending: boolean;
}

function formatFaDateTime(iso: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(d);
  } catch {
    return "";
  }
}

export const NewsCard = memo(function NewsCard({
  item,
  onSend,
  sending,
}: NewsCardProps) {
  const meta =
    SOURCE_META[item.source as SourceId] ?? {
      name: item.sourceName || item.source,
      badgeClass: CUSTOM_SOURCE_BADGE_CLASS,
    };
  const dateStr = formatFaDateTime(item.publishedAt);

  return (
    <Card className="overflow-hidden shadow-sm" data-testid="news-card">
      <CardContent className="p-0">
        <div className="flex gap-0">
          {item.imageUrl && (
            <div className="w-28 sm:w-36 shrink-0 relative">
              <img
                src={item.imageUrl}
                alt={item.title}
                className="h-full w-full object-cover"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
          )}
          <div className="flex-1 min-w-0 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge
                variant="outline"
                className={`${meta.badgeClass} font-medium`}
              >
                {meta.name}
              </Badge>
              {item.category && (
                <span className="text-muted-foreground flex items-center gap-1">
                  <Tag className="h-3 w-3" />
                  {item.category}
                </span>
              )}
              {dateStr && (
                <span className="text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {dateStr}
                </span>
              )}
              {item.sent ? (
                <Badge
                  variant="outline"
                  className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  ارسال‌شده
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="bg-orange-50 text-orange-700 border-orange-200"
                >
                  ارسال‌نشده
                </Badge>
              )}
            </div>

            <h3 className="font-semibold leading-7">
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="news-link underline-offset-4 hover:underline"
              >
                {item.title}
              </a>
            </h3>

            {item.summary && (
              <p className="text-sm text-muted-foreground leading-6 line-clamp-2">
                {item.summary}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {item.keywords.map((kw) => (
                  <Badge
                    key={kw}
                    variant="secondary"
                    className="text-xs font-normal"
                  >
                    {kw}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                >
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    منبع خبر
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </Button>
                {!item.sent && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => onSend(item)}
                    disabled={sending}
                    aria-label={`ارسال خبر ${item.title} به تلگرام`}
                  >
                    <Send className="h-3 w-3" />
                    ارسال به تلگرام
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
});
