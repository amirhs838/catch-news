/**
 * تعریف منابع پیش‌فرض که همیشه در سیستم موجود هستند.
 * توسط هر دو بک‌اند ذخیره‌سازی (Prisma و Blob) برای seed اولیه استفاده می‌شود.
 */
export interface BuiltinSourceDef {
  id: string;
  name: string;
  url: string;
  feedUrl: string;
}

export const BUILTIN_SOURCES: BuiltinSourceDef[] = [
  {
    id: "isna",
    name: "ایسنا",
    url: "https://www.isna.ir",
    feedUrl: "https://www.isna.ir/rss",
  },
  {
    id: "irna",
    name: "ایرنا",
    url: "https://www.irna.ir",
    feedUrl: "https://www.irna.ir/rss",
  },
  {
    id: "shana",
    name: "شانا",
    url: "https://www.shana.ir",
    feedUrl: "https://www.shana.ir/rss",
  },
];
