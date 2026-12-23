// საოპერაციო (ფისკალური) წელი — იწყება ყოველი წლის 1 ოქტომბერს.
//   2026 — გარდამავალი, კალენდარული: Q1 იან–მარ, Q2 აპრ–ივნ, Q3 ივლ–სექ (Q4 არ არსებობს).
//   2027-დან: Q1 = ოქტ–დეკ (წინა კალენდარული წლის), Q2 = იან–მარ, Q3 = აპრ–ივნ, Q4 = ივლ–სექ.
//   მაგ.: ოქტ 2026 → 2027 Q1, თებ 2027 → 2027 Q2, აგვ 2027 → 2027 Q4, ნოე 2027 → 2028 Q1.

export const FISCAL_START_YEAR = 2027; // პირველი ფისკალური წელი, რომელიც ოქტომბრიდან იწყება
const MONTH_SHORT = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];

/** კალენდარული წელი + თვე (1–12) → ფისკალური წელი და კვარტალი (1–4). */
export function fiscalOf(year: number, month: number): { year: number; quarter: number } {
  if (year < FISCAL_START_YEAR - 1 || (year === FISCAL_START_YEAR - 1 && month <= 9)) {
    return { year, quarter: Math.ceil(month / 3) };
  }
  if (month >= 10) return { year: year + 1, quarter: 1 };
  return { year, quarter: Math.ceil(month / 3) + 1 };
}

/** ISO თარიღი (წწწწ-თთ-დდ…) → ფისკალური წელი/კვარტალი; არასწორი თარიღისას null. */
export function fiscalOfDateStr(s?: string | null): { year: number; quarter: number } | null {
  if (!s || !/^\d{4}-\d{2}/.test(s)) return null;
  return fiscalOf(Number(s.substring(0, 4)), Number(s.substring(5, 7)));
}

/** Date ობიექტიდან. */
export function fiscalOfDate(d: Date): { year: number; quarter: number } {
  return fiscalOf(d.getFullYear(), d.getMonth() + 1);
}

/** ფისკალური კვარტლის თვეები: [{year, month}] (კალენდარული). 2026 Q4 — ცარიელი. */
export function fiscalQuarterMonths(fy: number, q: number): { year: number; month: number }[] {
  if (fy < FISCAL_START_YEAR) {
    if (fy === FISCAL_START_YEAR - 1 && q === 4) return [];
    return [1, 2, 3].map((k) => ({ year: fy, month: (q - 1) * 3 + k }));
  }
  if (q === 1) return [10, 11, 12].map((m) => ({ year: fy - 1, month: m }));
  return [1, 2, 3].map((k) => ({ year: fy, month: (q - 2) * 3 + k }));
}

/** ტექსტად: „ოქტ 2026 – დეკ 2026". */
export function fiscalQuarterLabel(fy: number, q: number): string {
  const ms = fiscalQuarterMonths(fy, q);
  if (!ms.length) return "არ არსებობს (გადავიდა 2027 Q1-ში)";
  const a = ms[0], b = ms[ms.length - 1];
  return `${MONTH_SHORT[a.month - 1]} ${a.year} – ${MONTH_SHORT[b.month - 1]} ${b.year}`;
}

/** თვე („01"–„12") ეკუთვნის თუ არა ფისკალურ კვარტალს რომელიმე მოცემულ წელში. */
export function monthInFiscalQuarter(mm: string, q: number, years: number[]): boolean {
  const m = Number(mm);
  return years.some((fy) => fiscalQuarterMonths(fy, q).some((x) => x.month === m));
}
