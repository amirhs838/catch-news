/**
 * نرمال‌سازی متن فارسی برای تطبیق کلمات کلیدی
 * یکسان‌سازی حروف عربی/فارسی، اعداد، اعراب و نیم‌فاصله
 */

const PERSIAN_DIGITS_START = 0x06f0;
const ARABIC_DIGITS_START = 0x0660;

export function normalizeFa(input: string): string {
  if (!input) return "";

  let s = input.normalize("NFC");

  // یکسان‌سازی ی و ک عربی با فارسی
  s = s.replace(/[\u064A\u0649]/g, "\u06CC");
  s = s.replace(/\u0643/g, "\u06A9");

  // یکسان‌سازی همزه‌ها و آ با ا
  s = s.replace(/[\u0622\u0623\u0625]/g, "\u0627");

  // ة به ه
  s = s.replace(/\u0629/g, "\u0647");

  // حذف کشیده و اعراب
  s = s.replace(/\u0640/g, "");
  s = s.replace(/[\u064B-\u065F\u0670]/g, "");

  // نیم‌فاصله به فاصله (برای تطبیق «نفت‌خام» با «نفت خام»)
  s = s.replace(/\u200c/g, " ");

  // یکسان‌سازی ارقام فارسی و عربی با لاتین
  s = s.replace(/[\u06F0-\u06F9]/g, (d) =>
    String.fromCharCode(d.charCodeAt(0) - PERSIAN_DIGITS_START + 48),
  );
  s = s.replace(/[\u0660-\u0669]/g, (d) =>
    String.fromCharCode(d.charCodeAt(0) - ARABIC_DIGITS_START + 48),
  );

  s = s.toLowerCase();
  s = s.replace(/\s+/g, " ").trim();

  return s;
}

/**
 * بررسی تطبیق کلمات کلیدی با متن خبر
 * خروجی: لیست کلیدواژه‌هایی که در متن پیدا شدند
 */
export function matchKeywords(text: string, keywords: string[]): string[] {
  const normalized = normalizeFa(text);
  if (!normalized) return [];

  return keywords.filter((kw) => {
    const nk = normalizeFa(kw);
    return nk.length > 0 && normalized.includes(nk);
  });
}
