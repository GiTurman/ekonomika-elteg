import { MultiSelect } from "./MultiSelect";
import { MODE_LABEL, periodOptions, type PeriodMode, type PeriodSel } from "@/lib/periodFilter";

// პერიოდის არჩევა: რეჟიმი (წელი / კვარტალი / თვე / თარიღებით) + მრავლობითი არჩევანი სხვადასხვა წლიდან.
export function PeriodPicker({ value, onChange, fiscalYears, onReset, showReset }: {
  value: PeriodSel;
  onChange: (v: PeriodSel) => void;
  fiscalYears: number[];
  onReset?: () => void;
  showReset?: boolean;
}) {
  const setMode = (mode: PeriodMode) => onChange({ mode, values: [], from: mode === "range" ? value.from : "", to: mode === "range" ? value.to : "" });
  const dateCls = "h-9 rounded-md border border-input bg-background px-2 text-sm";
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <div className="text-xs font-semibold text-muted-foreground mb-1">პერიოდი</div>
        <div className="inline-flex rounded-md border border-input bg-muted/40 p-0.5">
          {(Object.keys(MODE_LABEL) as PeriodMode[]).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)}
              className={"px-3 h-8 text-xs rounded " + (value.mode === m ? "bg-background shadow-sm font-semibold" : "text-muted-foreground hover:text-foreground")}>
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>
      {value.mode === "range" ? (
        <>
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">თარიღიდან</span>
            <input type="date" className={dateCls} value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">თარიღამდე</span>
            <input type="date" className={dateCls} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
        </>
      ) : (
        <div>
          <div className="text-xs text-muted-foreground mb-1">{value.mode === "year" ? "საოპერაციო წელი" : value.mode === "quarter" ? "კვარტლები (სხვადასხვა წლიდანაც)" : "თვეები (სხვადასხვა წლიდანაც)"}</div>
          <MultiSelect width={value.mode === "year" ? "w-40" : "w-64"} selected={value.values}
            onChange={(vals) => onChange({ ...value, values: vals })}
            options={periodOptions(value.mode, fiscalYears)} />
        </div>
      )}
      {showReset && onReset && (
        <button type="button" onClick={onReset} className="h-9 px-2 text-xs text-blue-600 hover:underline">ფილტრის გასუფთავება</button>
      )}
    </div>
  );
}
