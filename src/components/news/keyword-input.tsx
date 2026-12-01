"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { X, Plus } from "lucide-react";

interface KeywordInputProps {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  disabled?: boolean;
}

export function KeywordInput({ keywords, onChange, disabled }: KeywordInputProps) {
  const [draft, setDraft] = useState("");

  const addKeyword = () => {
    const value = draft.trim();
    if (!value) return;
    if (keywords.includes(value)) {
      setDraft("");
      return;
    }
    if (keywords.length >= 20) return;
    onChange([...keywords, value]);
    setDraft("");
  };

  const removeKeyword = (kw: string) => {
    onChange(keywords.filter((k) => k !== kw));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addKeyword();
    }
  };

  return (
    <div className="space-y-3" data-testid="keyword-input">
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="مثلاً: نفت خام، گاز، پتروشیمی..."
          disabled={disabled}
          aria-label="کلمه کلیدی جدید"
        />
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={addKeyword}
          disabled={disabled || !draft.trim() || keywords.length >= 20}
          aria-label="افزودن کلمه کلیدی"
          className="shrink-0"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {keywords.length > 0 ? (
        <div className="flex flex-wrap gap-2" data-testid="keyword-chips">
          {keywords.map((kw) => (
            <Badge
              key={kw}
              variant="outline"
              className="gap-1 py-1 ps-3 pe-1 text-sm bg-secondary"
            >
              {kw}
              <button
                type="button"
                onClick={() => removeKeyword(kw)}
                disabled={disabled}
                aria-label={`حذف کلمه کلیدی ${kw}`}
                className="rounded-full p-0.5 transition-colors hover:bg-destructive/15 hover:text-destructive focus-visible:outline focus-visible:outline-1 focus-visible:outline-ring"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </Badge>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          هنوز کلمه کلیدی ثبت نشده است. کلمات را با دکمه بالا یا کلید Enter اضافه
          کنید.
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        حداکثر ۲۰ کلمه کلیدی ({keywords.length}/20)
      </p>
    </div>
  );
}
