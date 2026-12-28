// პერიოდის ფილტრი — ერთი არჩევანი, ოთხი რეჟიმი (საოპერაციო წლით, 1 ოქტომბრიდან):
//   year    — საოპერაციო წლები ("2027"), რამდენიმეც
//   quarter — წელი+კვარტალი ("2026-Q3", "2027-Q1"), სხვადასხვა წლიდან ერთად
//   month   — კალენდარული თვეები ("2026-10", "2027-02"), სხვადასხვა წლიდან ერთად (დაკონტრაქტების თარიღით)
//   range   — თარიღიდან / თარიღამდე (დაკონტრაქტების თარიღით)
import { fiscalOf, fiscalQuarterLabel, fiscalQuarterMonths, FISCAL_START_YEAR } from "./fiscal";

export type PeriodMode = "year" | "quarter" | "month" | "range";
export interface PeriodSel { mode: PeriodMode; values: string[]; from: string; to: string }

export const MODE_LABEL: Record<PeriodMode, string> = { year: "წელი", quarter: "კვარტალი", month: "თვე", range: "თარიღებით" };
const MONTH_SHORT = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];

export const defaultPeriod = (curFiscalYear: number): PeriodSel => ({ mode: "year", values: [String(curFiscalYear)], from: "", to: "" });
export const isDefaultPeriod = (s: PeriodSel, curFiscalYear: number) =>
  s.mode === "year" && s.values.length === 1 && s.values[0] === String(curFiscalYear);

/** ჩანაწერის პერიოდი: საოპერაციო წელი, კვარტალი (1–4) და (არჩევითი) ISO თარიღი. */
export interface PeriodOf { year: number; quarter: number; date?: string }

/** შეესაბამება თუ არა ჩანაწერი არჩეულ პერიოდს. თვე/თარიღები — მხოლოდ თარიღიანი ჩანაწერები. */
export function matchPeriod(s: PeriodSel, p: PeriodOf): boolean {
  if (s.mode === "year") return s.values.length === 0 || s.values.includes(String(p.year));
  if (s.mode === "quarter") return s.values.length === 0 || s.values.includes(`${p.year}-Q${p.quarter}`);
  const d = p.date && /^\d{4}-\d{2}/.test(p.date) ? p.date : "";
  if (s.mode === "month") return s.values.length === 0 || (!!d && s.values.includes(d.slice(0, 7)));
  if (!s.from && !s.to) return true;
  if (!d) return false;
  const day = d.slice(0, 10);
  return (!s.from || day >= s.from) && (!s.to || day <= s.to);
}

/** გეგმისთვის: რომელ (საოპერაციო წელი, კვარტალი) წყვილებს ფარავს არჩევანი. */
export function planPairs(s: PeriodSel, curFiscalYear: number): { year: number; quarter: number }[] {
  // 2026 Q4 არ არსებობს (გადავიდა 2027 Q1-ში)
  const all = (y: number) => [1, 2, 3, 4].filter((q) => !(y === FISCAL_START_YEAR - 1 && q === 4)).map((q) => ({ year: y, quarter: q }));
  const uniq = (xs: { year: number; quarter: number }[]) => {
    const m = new Map(xs.map((x) => [`${x.year}-${x.quarter}`, x]));
    return Array.from(m.values()).sort((a, b) => a.year - b.year || a.quarter - b.quarter);
  };
  if (s.mode === "year") return uniq((s.values.length ? s.values.map(Number) : [curFiscalYear]).flatMap(all));
  if (s.mode === "quarter") {
    if (!s.values.length) return all(curFiscalYear);
    return uniq(s.values.map((v) => ({ year: Number(v.slice(0, 4)), quarter: Number(v.slice(6)) })));
  }
  if (s.mode === "month") {
    if (!s.values.length) return all(curFiscalYear);
    return uniq(s.values.map((v) => fiscalOf(Number(v.slice(0, 4)), Number(v.slice(5, 7)))));
  }
  if (!s.from && !s.to) return all(curFiscalYear);
  const start = s.from || s.to, end = s.to || s.from;
  let y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7));
  const ey = Number(end.slice(0, 4)), em = Number(end.slice(5, 7));
  const out: { year: number; quarter: number }[] = [];
  for (let i = 0; i < 120 && (y < ey || (y === ey && m <= em)); i++) {
    out.push(fiscalOf(y, m));
    m++; if (m > 12) { m = 1; y++; }
  }
  return uniq(out.length ? out : all(curFiscalYear));
}

/** ცხრილები/გრაფიკები, რომლებიც ერთ წელზეა — არჩევანის ბოლო საოპერაციო წელი. */
export const chartYearOf = (s: PeriodSel, cur: number) => Math.max(...planPairs(s, cur).map((x) => x.year));
/** ამ წლის არჩეული კვარტლები (ცარიელისას ოთხივე). */
export const quartersInYear = (s: PeriodSel, cur: number, year: number) => {
  const qs = planPairs(s, cur).filter((x) => x.year === year).map((x) => x.quarter);
  return qs.length ? qs : [1, 2, 3, 4];
};

/** არჩევის ვარიანტები მოცემული საოპერაციო წლებისთვის. */
export function periodOptions(mode: PeriodMode, fiscalYears: number[]): { value: string; label: string }[] {
  const years = Array.from(new Set(fiscalYears)).sort((a, b) => a - b);
  if (mode === "year") return years.map((y) => ({ value: String(y), label: String(y) }));
  if (mode === "quarter") return years.flatMap((y) => [1, 2, 3, 4]
    .filter((q) => !(y === FISCAL_START_YEAR - 1 && q === 4))
    .map((q) => ({ value: `${y}-Q${q}`, label: `${y} Q${q} (${fiscalQuarterLabel(y, q)})` })));
  if (mode === "month") return years.flatMap((y) => [1, 2, 3, 4].flatMap((q) => fiscalQuarterMonths(y, q)))
    .map((x) => ({ value: `${x.year}-${String(x.month).padStart(2, "0")}`, label: `${MONTH_SHORT[x.month - 1]} ${x.year}` }));
  return [];
}

/** მოკლე ტექსტი სათაურებისთვის. */
export function periodLabel(s: PeriodSel): string {
  if (s.mode === "range") {
    if (!s.from && !s.to) return "ყველა თარიღი";
    return `${s.from || "…"} — ${s.to || "…"}`;
  }
  if (!s.values.length) return s.mode === "year" ? "ყველა წელი" : "ყველა";
  const opts = periodOptions(s.mode, s.values.map((v) => Number(v.slice(0, 4))).flatMap((y) => [y - 1, y, y + 1]));
  const lab = (v: string) => (s.mode === "quarter" ? v.replace("-", " ") : opts.find((o) => o.value === v)?.label ?? v);
  return s.values.length <= 3 ? s.values.map(lab).join(", ") : `${s.values.length} არჩეული`;
}
