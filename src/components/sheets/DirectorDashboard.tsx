import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";
import { listPipelineProjects, type PipelineProject } from "@/lib/pipeline";
import { listSalesPlans, type SalesPlan } from "@/lib/salesPlans";
import { listArchiveFull, type ArchiveEntryFull } from "@/lib/archive";
import { listUsers, isSalesRole, type AppUser } from "@/lib/access";
import { computeEconomics } from "@/lib/econ-calc";
import { normalizeAppState } from "@/lib/econ-defaults";
import { MultiSelect } from "./MultiSelect";
import { fiscalOfDate, fiscalOfDateStr, fiscalQuarterLabel } from "@/lib/fiscal";
import { PROJECT_STATUS_LABEL, type ProjectStatus } from "@/lib/econ-types";

// ============================================================================
// შემაჯამებელი დაშბორდი — გენ. დირექტორისა და ფინანსებისთვის. მხოლოდ ნახვა.
// წყაროები: ფორმა 505 (pipeline_projects), გეგმები (sales_plans),
// განფასებების არქივი (app_backups).
// ============================================================================

type P = PipelineProject & {
  name?: string; status?: string; statusDetail?: string; manager?: string; brand?: string;
  value?: number | string; revenue?: number | string; kleemannValue?: number | string; hitachiValue?: number | string;
  probability?: number | string; quarter?: string; year?: number | string; contractDate?: string; planShare?: number | string;
};

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdK = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000)}k`);
const pct = (n: number) => (Number.isFinite(n) ? (n * 100).toFixed(1) + "%" : "—");

const isLost = (p: P) => p.statusDetail === "წაგებული";
const isContracted = (p: P) => p.status === "დაკონტრაქტებული" && !isLost(p);
const projYear = (p: P) => {
  const f = fiscalOfDateStr(p.contractDate); // თარიღი ჭარბობს — საოპერაციო წესით
  if (f) return String(f.year);
  const y = String(p.year ?? "").trim();
  if (/^\d{4}$/.test(y)) return y;
  return String(fiscalOfDate(new Date()).year);
};
const projQuarter = (p: P) => {
  const f = fiscalOfDateStr(p.contractDate);
  if (f) return "Q" + f.quarter;
  return p.quarter || "";
};
const BUCKETS = ["დაკონტრაქტებული", "90%", "80%", "70%", "60%", "50%", "<50%"] as const;
type Bucket = (typeof BUCKETS)[number];
const BUCKET_WEIGHT: Record<Bucket, number> = { "დაკონტრაქტებული": 1, "90%": 0.9, "80%": 0.8, "70%": 0.7, "60%": 0.6, "50%": 0.5, "<50%": 0.3 };
const BUCKET_COLOR: Record<Bucket, string> = {
  "დაკონტრაქტებული": "#047857", "90%": "#16a34a", "80%": "#65a30d", "70%": "#ca8a04", "60%": "#ea580c", "50%": "#dc2626", "<50%": "#94a3b8",
};
const bucketOf = (p: P): Bucket => {
  if ((BUCKETS as readonly string[]).includes(p.status ?? "")) return p.status as Bucket;
  if (p.status === "პოტ. 60%+") return "60%";
  if (p.status === "პოტ. 60%-") return "50%";
  return "<50%";
};
const probOf = (p: P) => {
  if (isContracted(p)) return 1;
  const v = num(p.probability);
  return v > 0 ? Math.min(v, 100) / 100 : BUCKET_WEIGHT[bucketOf(p)];
};
const shareOf = (p: P) => { const v = num(p.planShare); return v > 0 && v <= 100 ? v / 100 : 1; };
const BRANDS = ["Kleemann", "Hitachi", "Fuji", "სხვა"] as const;
const brandOf = (b?: string) => {
  const x = String(b || "").toLowerCase();
  if (x.includes("kleemann")) return "Kleemann";
  if (x.includes("hitach")) return "Hitachi";
  if (x.includes("fuji")) return "Fuji";
  return "სხვა";
};
function managerMatches(manager: string | undefined, rep: string): boolean {
  if (!manager) return false;
  const tokens = rep.replace(/\./g, " ").split(/\s+/).filter((t) => t.length >= 3);
  return tokens.some((t) => manager.includes(t));
}

type Pricing = {
  id: string; name: string; date: Date; status: ProjectStatus; price: number; markup: number; margin: number; analytics: boolean;
  byBrand: Record<string, { price: number; markup: number }>; // დანადგარების მიხედვით, ბრენდის ჯგუფებად
};

function Kpi({ title, value, sub, tone }: { title: string; value: string; sub?: string; tone?: "good" | "bad" | "warn" }) {
  const toneCls = tone === "good" ? "text-emerald-600 dark:text-emerald-400" : tone === "bad" ? "text-rose-600 dark:text-rose-400" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : "";
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{title}</div>
        <div className={"text-2xl font-bold tabular-nums mt-1 " + toneCls}>{value}</div>
        {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
      </CardContent>
    </Card>
  );
}

export function DirectorDashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<P[]>([]);
  const [plans, setPlans] = useState<SalesPlan[]>([]);
  const [archive, setArchive] = useState<ArchiveEntryFull[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const curYear = String(fiscalOfDate(new Date()).year); // საოპერაციო წელი (1 ოქტომბრიდან)
  // მრავლობითი არჩევანი; ცარიელი = ყველა
  const [yearsSel, setYearsSel] = useState<string[]>([curYear]);
  const [quartersSel, setQuartersSel] = useState<string[]>([]);

  const load = async () => {
    setLoading(true); setError(null);
    const errs: string[] = [];
    const safe = async <T,>(f: () => Promise<T>, label: string, fallback: T): Promise<T> => {
      try { return await f(); } catch (e) { console.error("[director]", label, e); errs.push(label); return fallback; }
    };
    const [pp, pl, ar, us] = await Promise.all([
      safe(listPipelineProjects, "ფორმა 505", [] as PipelineProject[]),
      safe(listSalesPlans, "გეგმები", [] as SalesPlan[]),
      safe(listArchiveFull, "არქივი", [] as ArchiveEntryFull[]),
      safe(listUsers, "მომხმარებლები", [] as AppUser[]),
    ]);
    setProjects(pp as P[]); setPlans(pl); setArchive(ar); setUsers(us);
    if (errs.length) setError("ვერ ჩაიტვირთა: " + errs.join(", "));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const planYears = yearsSel.length ? yearsSel.map(Number) : [Number(curYear)];
  const yearNum = Math.max(...planYears); // კვარტლების გრაფიკი — ბოლო არჩეული წელი
  const qSel = quartersSel.length ? quartersSel.map((q) => Number(q.slice(1))) : [1, 2, 3, 4];
  const inYear = (p: P) => yearsSel.length === 0 || yearsSel.includes(projYear(p));
  const inPeriod = (p: P) => inYear(p) && (quartersSel.length === 0 || quartersSel.includes(projQuarter(p)));
  const periodLabel = `${yearsSel.length ? yearsSel.join(", ") : "ყველა წელი"}${quartersSel.length ? " · " + quartersSel.join(", ") : ""}`;

  const years = useMemo(() => {
    const s = new Set<string>([curYear, String(Number(curYear) - 1)]);
    projects.forEach((p) => s.add(projYear(p)));
    archive.forEach((a) => s.add(String(fiscalOfDate(new Date(a.created_at)).year)));
    return Array.from(s).sort().reverse();
  }, [projects, archive, curYear]);

  // განფასებები (არქივი) — ეკონომიკის გამოთვლა თითოეულზე
  const pricings: Pricing[] = useMemo(() => archive.map((a) => {
    let price = 0, markup = 0, margin = 0;
    const byBrand: Record<string, { price: number; markup: number }> = {};
    try {
      const st = normalizeAppState(a.data as any);
      const eco = computeEconomics(st);
      price = eco.report.priceNoVat; markup = eco.report.markupTotal; margin = eco.report.totalMarginPct;
      const brandById = new Map(st.project.units.map((u) => [u.id, brandOf(u.brand)]));
      for (const r of eco.units) {
        const g = brandById.get(r.id) ?? "სხვა";
        const cur = byBrand[g] ?? (byBrand[g] = { price: 0, markup: 0 });
        cur.price += r.priceNoVat; cur.markup += r.markup;
      }
    } catch { /* არასრული ჩანაწერი */ }
    return {
      id: a.id, name: a.name, date: new Date(a.created_at),
      status: ((a.data as any)?.project?.status ?? "in_progress") as ProjectStatus,
      price, markup, margin, analytics: a.include_in_analytics !== false, byBrand,
    };
  }), [archive]);

  const m = useMemo(() => {
    const period = projects.filter(inPeriod);
    const contracted = period.filter(isContracted);
    const lost = period.filter(isLost);
    const active = period.filter((p) => !isContracted(p) && !isLost(p));
    const factRev = contracted.reduce((a, p) => a + num(p.revenue), 0);
    const factValue = contracted.reduce((a, p) => a + num(p.value), 0);
    const planTotal = plans.filter((pl) => planYears.includes(pl.year) && qSel.includes(pl.quarter) && pl.scope === "overall").reduce((a, pl) => a + pl.planUsd, 0);
    const activeValue = active.reduce((a, p) => a + num(p.value), 0);
    const activeRev = active.reduce((a, p) => a + num(p.revenue), 0);
    const weighted = active.reduce((a, p) => a + num(p.revenue) * probOf(p), 0);
    const plus60 = active.filter((p) => probOf(p) >= 0.6).reduce((a, p) => a + num(p.revenue), 0);
    const winRate = contracted.length + lost.length ? contracted.length / (contracted.length + lost.length) : NaN;

    // გეგმა vs ფაქტი კვარტლებით (არჩეული წელი)
    const yearProjects = projects.filter((p) => projYear(p) === String(yearNum));
    let cPlan = 0, cFact = 0;
    const byQuarter = [1, 2, 3, 4].map((qi) => {
      const q = "Q" + qi;
      const fact = yearProjects.filter((p) => isContracted(p) && projQuarter(p) === q).reduce((a, p) => a + num(p.revenue), 0);
      const plan = plans.filter((pl) => pl.year === yearNum && pl.quarter === qi && pl.scope === "overall").reduce((a, pl) => a + pl.planUsd, 0);
      const pipe = yearProjects.filter((p) => !isContracted(p) && !isLost(p) && projQuarter(p) === q).reduce((a, p) => a + num(p.revenue) * probOf(p), 0);
      cPlan += plan; cFact += fact;
      return { name: q, "ფაქტი": Math.round(fact), "გეგმა": Math.round(plan), "შეწონილი პაიპლაინი": Math.round(pipe), "ნაზარდი ფაქტი": Math.round(cFact), "ნაზარდი გეგმა": Math.round(cPlan) };
    });

    // პაიპლაინი ალბათობის საფეხურებით
    const byBucket = BUCKETS.map((b) => {
      const list = period.filter((p) => !isLost(p) && bucketOf(p) === b);
      return { name: b, n: list.length, value: list.reduce((a, p) => a + num(p.value), 0), revenue: list.reduce((a, p) => a + num(p.revenue), 0) };
    });

    // ბრენდები
    const byBrand = BRANDS.map((g) => ({
      name: g,
      contracted: contracted.filter((p) => brandOf(p.brand) === g).reduce((a, p) => a + num(p.value), 0),
      contractedN: contracted.filter((p) => brandOf(p.brand) === g).length,
      pipeline: active.filter((p) => brandOf(p.brand) === g).reduce((a, p) => a + num(p.value), 0),
      pipelineN: active.filter((p) => brandOf(p.brand) === g).length,
    }));

    // წარმომადგენლები
    const reps = users.filter((u) => isSalesRole(u.role));
    const repRows = reps.map((r) => {
      const mine = period.filter((p) => managerMatches(p.manager, r.name));
      const c = mine.filter(isContracted);
      const act = mine.filter((p) => !isContracted(p) && !isLost(p));
      const plan = plans.filter((pl) => planYears.includes(pl.year) && qSel.includes(pl.quarter) && pl.scope === "overall" && pl.salesPersonId === r.id).reduce((a, pl) => a + pl.planUsd, 0);
      const fact = c.reduce((a, p) => a + num(p.revenue) * shareOf(p), 0);
      return {
        name: r.name, plan, fact, contractedN: c.length,
        activeN: act.length, activeValue: act.reduce((a, p) => a + num(p.value), 0),
        weighted: act.reduce((a, p) => a + num(p.revenue) * probOf(p), 0),
        lostN: mine.filter(isLost).length,
      };
    }).filter((r) => r.plan > 0 || r.contractedN > 0 || r.activeN > 0)
      .sort((a, b) => b.fact - a.fact);

    // განფასებები პერიოდში (შექმნის თარიღით)
    const inPricingPeriod = (x: Pricing) =>
      { const f = fiscalOfDate(x.date); return (yearsSel.length === 0 || yearsSel.includes(String(f.year))) && (quartersSel.length === 0 || quartersSel.includes("Q" + f.quarter)); }
    const pr = pricings.filter(inPricingPeriod);
    const prA = pr.filter((x) => x.analytics && x.price > 0);
    const prTotal = prA.reduce((a, x) => a + x.price, 0);
    const prMarkup = prA.reduce((a, x) => a + x.markup, 0);
    const byStatus = (["in_progress", "won", "lost", "stalled"] as ProjectStatus[]).map((s) => {
      const l = prA.filter((x) => x.status === s);
      return { s, n: l.length, sum: l.reduce((a, x) => a + x.price, 0) };
    });

    // ბრენდების მომგებიანობა — დაკონტრაქტებული (ფორმა 505) და განფასებები (არქივი) არჩეულ პერიოდში
    const brandProfit = BRANDS.map((g) => {
      const c = contracted.filter((p) => brandOf(p.brand) === g);
      const cValue = c.reduce((a, p) => a + num(p.value), 0);
      const cRev = c.reduce((a, p) => a + num(p.revenue), 0);
      const withBrand = prA.filter((x) => x.byBrand[g]);
      const pPrice = withBrand.reduce((a, x) => a + x.byBrand[g].price, 0);
      const pMarkup = withBrand.reduce((a, x) => a + x.byBrand[g].markup, 0);
      const won = withBrand.filter((x) => x.status === "won");
      const wPrice = won.reduce((a, x) => a + x.byBrand[g].price, 0);
      const wMarkup = won.reduce((a, x) => a + x.byBrand[g].markup, 0);
      return { name: g, cN: c.length, cValue, cRev, cPct: cValue ? cRev / cValue : NaN,
        pN: withBrand.length, pPrice, pMarkup, pPct: pPrice ? pMarkup / pPrice : NaN,
        wN: won.length, wMarkup, wPct: wPrice ? wMarkup / wPrice : NaN };
    });

    return {
      brandProfit,
      contracted, lost, active, factRev, factValue, planTotal, activeValue, activeRev, weighted, plus60, winRate,
      byQuarter, byBucket, byBrand, repRows,
      pricingN: pr.length, pricingAN: prA.length, prAvgMargin: prTotal ? prMarkup / prTotal : NaN, prTotal, byStatus, latest: pr.slice(0, 10),
    };
  }, [projects, plans, users, pricings, yearsSel, quartersSel]);

  const execPct = m.planTotal ? m.factRev / m.planTotal : NaN;

  if (loading) {
    return <div className="flex items-center justify-center py-16 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> იტვირთება…</div>;
  }

  return (
    <div className="space-y-6">
      {/* ფილტრი */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h2 className="text-lg font-semibold">შემაჯამებელი დაშბორდი</h2>
          <p className="text-xs text-muted-foreground">გაყიდვები, პაიპლაინი, გეგმის შესრულება და განფასებები — ერთ გვერდზე. პერიოდი: {periodLabel} · საოპერაციო წელი იწყება 1 ოქტომბერს</p>
        </div>
        <div className="flex items-end gap-2 ml-auto">
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">წელი</span>
            <MultiSelect width="w-36" selected={yearsSel} onChange={setYearsSel} options={years.map((y) => ({ value: y, label: y }))} /></label>
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">კვარტალი</span>
            <MultiSelect width="w-36" selected={quartersSel} onChange={setQuartersSel} options={["Q1", "Q2", "Q3", "Q4"].map((q) => ({ value: q, label: yearsSel.length === 1 ? `${q} (${fiscalQuarterLabel(Number(yearsSel[0]), Number(q.slice(1)))})` : q }))} /></label>
          <Button size="sm" variant="outline" onClick={load}><RefreshCw className="h-4 w-4 mr-1" /> განახლება</Button>
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi title="გეგმის შესრულება (მარჟა)" value={pct(execPct)}
          sub={`ფაქტი ${usd(m.factRev)} / გეგმა ${usd(m.planTotal)}`}
          tone={!Number.isFinite(execPct) ? undefined : execPct >= 1 ? "good" : execPct >= 0.7 ? "warn" : "bad"} />
        <Kpi title="დაკონტრაქტებული (ღირებულება)" value={usd(m.factValue)} sub={`${m.contracted.length} პროექტი`} />
        <Kpi title="აქტიური პაიპლაინი" value={usd(m.activeValue)} sub={`${m.active.length} პროექტი · მარჟა ${usd(m.activeRev)}`} />
        <Kpi title="შეწონილი პაიპლაინი (მარჟა)" value={usd(m.weighted)} sub={`მ.შ. 60%+ : ${usd(m.plus60)}`} />
        <Kpi title="მოგების კოეფიციენტი" value={pct(m.winRate)} sub={`მოგებული ${m.contracted.length} · წაგებული ${m.lost.length}`}
          tone={!Number.isFinite(m.winRate) ? undefined : m.winRate >= 0.5 ? "good" : "warn"} />
        <Kpi title="განფასებები — საშ. მარჟა" value={pct(m.prAvgMargin)} sub={`${m.pricingN} განფასება · ${usd(m.prTotal)}`} />
      </div>

      {/* გრაფიკები */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">გეგმა vs ფაქტი კვარტლებით — {yearNum}</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={m.byQuarter}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={usdK} tick={{ fontSize: 11 }} width={60} />
                <Tooltip formatter={(v: any) => usd(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="ფაქტი" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="შეწონილი პაიპლაინი" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                <Line dataKey="გეგმა" stroke="#64748b" strokeWidth={2} strokeDasharray="5 5" />
                <Line dataKey="ნაზარდი ფაქტი" stroke="#0ea5e9" strokeWidth={2} />
                <Line dataKey="ნაზარდი გეგმა" stroke="#a855f7" strokeWidth={2} strokeDasharray="3 3" />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">პაიპლაინი ალბათობის მიხედვით — {periodLabel}</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m.byBucket}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={usdK} tick={{ fontSize: 11 }} width={60} />
                <Tooltip formatter={(v: any, k: any) => [usd(Number(v)), k === "value" ? "ღირებულება" : "მარჟა"]} />
                <Bar dataKey="value" name="ღირებულება" radius={[4, 4, 0, 0]}>
                  {m.byBucket.map((b) => <Cell key={b.name} fill={BUCKET_COLOR[b.name as Bucket]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* წარმომადგენლები */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">წარმომადგენლები — {periodLabel}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead>წარმომადგენელი</TableHead>
                <TableHead className="text-right">გეგმა</TableHead>
                <TableHead className="text-right">ფაქტი (მარჟა)</TableHead>
                <TableHead className="text-right">შესრულება</TableHead>
                <TableHead className="text-right">დაკონტრ.</TableHead>
                <TableHead className="text-right">აქტიური</TableHead>
                <TableHead className="text-right">აქტიურის ღირებულება</TableHead>
                <TableHead className="text-right">შეწონილი (მარჟა)</TableHead>
                <TableHead className="text-right">წაგებული</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.repRows.map((r) => {
                const e = r.plan ? r.fact / r.plan : NaN;
                return (
                  <TableRow key={r.name}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{usd(r.plan)}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(r.fact)}</TableCell>
                    <TableCell className={"text-right tabular-nums font-semibold " + (!Number.isFinite(e) ? "text-muted-foreground" : e >= 1 ? "text-emerald-600" : e >= 0.7 ? "text-amber-600" : "text-rose-600")}>{pct(e)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.contractedN}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.activeN}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(r.activeValue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(r.weighted)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{r.lostN}</TableCell>
                  </TableRow>
                );
              })}
              {m.repRows.length === 0 && <TableRow><TableCell colSpan={9} className="text-center text-sm text-muted-foreground py-6">ამ პერიოდში მონაცემი არ არის.</TableCell></TableRow>}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground mt-2">ფაქტი — დაკონტრაქტებული პროექტების მარჟა × „გეგმაში გათვალისწინების %". შეწონილი — აქტიური პროექტების მარჟა × ალბათობა.</p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* ბრენდები */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">ბრენდები — {periodLabel}</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>ბრენდი</TableHead>
                  <TableHead className="text-right">დაკონტრაქტებული</TableHead>
                  <TableHead className="text-right">წილი</TableHead>
                  <TableHead className="text-right">პაიპლაინი</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {m.byBrand.map((b) => (
                  <TableRow key={b.name}>
                    <TableCell className="font-medium">{b.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(b.contracted)} <span className="text-xs text-muted-foreground">({b.contractedN})</span></TableCell>
                    <TableCell className="text-right tabular-nums">{pct(m.factValue ? b.contracted / m.factValue : NaN)}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(b.pipeline)} <span className="text-xs text-muted-foreground">({b.pipelineN})</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* განფასებების სტატუსები */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">განფასებები სტატუსით — {periodLabel}</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>სტატუსი</TableHead>
                  <TableHead className="text-right">რაოდენობა</TableHead>
                  <TableHead className="text-right">ფასი დღგ-ს გარეშე</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {m.byStatus.map((s) => (
                  <TableRow key={s.s}>
                    <TableCell className="font-medium">{PROJECT_STATUS_LABEL[s.s]}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.n}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(s.sum)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-xs text-muted-foreground mt-2">არქივის ჩანაწერები შექმნის თარიღით; მხოლოდ „ანალიტიკაში ჩართული".</p>
          </CardContent>
        </Card>
      </div>

      {/* ბრენდების მომგებიანობა */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">ბრენდების მომგებიანობა — {periodLabel}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead rowSpan={2}>ბრენდი</TableHead>
                <TableHead colSpan={4} className="text-center border-l">დაკონტრაქტებული (ფორმა 505)</TableHead>
                <TableHead colSpan={4} className="text-center border-l">განფასებები (არქივი)</TableHead>
                <TableHead colSpan={2} className="text-center border-l">მ.შ. მოგებული განფასებები</TableHead>
              </TableRow>
              <TableRow className="text-xs">
                <TableHead className="text-right border-l">რაოდ.</TableHead>
                <TableHead className="text-right">ღირებულება</TableHead>
                <TableHead className="text-right">მარჟა</TableHead>
                <TableHead className="text-right">მარჟა %</TableHead>
                <TableHead className="text-right border-l">რაოდ.</TableHead>
                <TableHead className="text-right">ფასი დღგ-ს გარეშე</TableHead>
                <TableHead className="text-right">ფასნამატი</TableHead>
                <TableHead className="text-right">მარჟა %</TableHead>
                <TableHead className="text-right border-l">ფასნამატი</TableHead>
                <TableHead className="text-right">მარჟა %</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.brandProfit.map((b) => (
                <TableRow key={b.name}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell className="text-right tabular-nums border-l">{b.cN}</TableCell>
                  <TableCell className="text-right tabular-nums">{usd(b.cValue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{usd(b.cRev)}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{pct(b.cPct)}</TableCell>
                  <TableCell className="text-right tabular-nums border-l">{b.pN}</TableCell>
                  <TableCell className="text-right tabular-nums">{usd(b.pPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums">{usd(b.pMarkup)}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{pct(b.pPct)}</TableCell>
                  <TableCell className="text-right tabular-nums border-l">{usd(b.wMarkup)} <span className="text-xs text-muted-foreground">({b.wN})</span></TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{pct(b.wPct)}</TableCell>
                </TableRow>
              ))}
              {(() => {
                const t = m.brandProfit.reduce((a, b) => ({ cN: a.cN + b.cN, cValue: a.cValue + b.cValue, cRev: a.cRev + b.cRev, pPrice: a.pPrice + b.pPrice, pMarkup: a.pMarkup + b.pMarkup, wMarkup: a.wMarkup + b.wMarkup }),
                  { cN: 0, cValue: 0, cRev: 0, pPrice: 0, pMarkup: 0, wMarkup: 0 });
                return (
                  <TableRow className="bg-muted/50 font-semibold">
                    <TableCell>ჯამი</TableCell>
                    <TableCell className="text-right tabular-nums border-l">{t.cN}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(t.cValue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(t.cRev)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(t.cValue ? t.cRev / t.cValue : NaN)}</TableCell>
                    <TableCell className="text-right tabular-nums border-l">{m.pricingAN}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(t.pPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(t.pMarkup)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(t.pPrice ? t.pMarkup / t.pPrice : NaN)}</TableCell>
                    <TableCell className="text-right tabular-nums border-l">{usd(t.wMarkup)}</TableCell>
                    <TableCell />
                  </TableRow>
                );
              })()}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground mt-2">
            დაკონტრაქტებული: მარჟა % = მარჟა ÷ სრული ღირებულება (ფორმა 505). განფასებები: მარჟა % = ფასნამატი ÷ ფასი დღგ-ს გარეშე,
            დანადგარების მიხედვით ბრენდებად დაყოფილი (ერთ პროექტში რამდენიმე ბრენდი შეიძლება იყოს); მხოლოდ „ანალიტიკაში ჩართული".
          </p>
        </CardContent>
      </Card>

        {/* ბოლო განფასებები */}
      <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">ბოლო განფასებები</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="text-xs">
                  <TableHead>პროექტი</TableHead>
                  <TableHead>სტატუსი</TableHead>
                  <TableHead className="text-right">ფასი დღგ-ს გარეშე</TableHead>
                  <TableHead className="text-right">მარჟა</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {m.latest.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell><div className="font-medium text-sm">{x.name}</div><div className="text-xs text-muted-foreground">{x.date.toLocaleDateString("ka-GE")}</div></TableCell>
                    <TableCell className="text-xs">{PROJECT_STATUS_LABEL[x.status] ?? x.status}</TableCell>
                    <TableCell className="text-right tabular-nums">{x.price ? usd(x.price) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{x.price ? pct(x.margin) : "—"}</TableCell>
                  </TableRow>
                ))}
                {m.latest.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-6">ამ პერიოდში განფასება არ არის.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

    </div>
  );
}
