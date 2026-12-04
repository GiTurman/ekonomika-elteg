import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumberInput, fmtUsd, computedCls } from "./sheet-ui";
import { Plus, Trash2, Ship } from "lucide-react";
import type { TransportLine, TransportMode, TransportUnitType } from "@/lib/econ-types";
import {
  TRANSPORT_MODE_LABEL, TRANSPORT_UNIT, UNITS_BY_MODE, newTransportLine,
  lineTotal, lineVolume, linesTotal, linesVolume,
} from "@/lib/transport";

const selCls = "h-8 w-full rounded-md border bg-background px-2 text-xs";
const fmtM3 = (v: number) => (v ? v.toLocaleString("en-US", { maximumFractionDigits: 1 }) + " მ³" : "—");

// საერთაშორისო ტრანსპორტირება — ტიპი, კონტეინერის ზომა (რამდენიმე ხაზი), მოცულობა, ფასი.
// ხაზების ჯამი ავტომატურად ხდება „საერთაშ. ტრანსპ. — ჯამი".
export function TransportSection({ lines, editable, onChange }: {
  lines: TransportLine[];
  editable: boolean;
  onChange: (lines: TransportLine[], total: number) => void;
}) {
  const push = (next: TransportLine[]) => onChange(next, Math.round(linesTotal(next) * 100) / 100);
  const update = (i: number, patch: Partial<TransportLine>) => {
    const next = lines.map((l, j) => {
      if (j !== i) return l;
      const u = { ...l, ...patch };
      // ტრანსპორტის ტიპის შეცვლისას ერთეული უნდა იყოს დასაშვები ამ ტიპისთვის
      if (patch.mode && !UNITS_BY_MODE[u.mode].includes(u.unit)) {
        u.unit = UNITS_BY_MODE[u.mode][0];
        u.volumeM3 = TRANSPORT_UNIT[u.unit].volumeM3;
      }
      // ერთეულის შეცვლისას მოცულობა სტანდარტულზე ბრუნდება (შემდეგ შესწორებადია)
      if (patch.unit) u.volumeM3 = TRANSPORT_UNIT[patch.unit].volumeM3;
      return u;
    });
    push(next);
  };
  const add = () => {
    const last = lines[lines.length - 1];
    push([...lines, newTransportLine(last?.mode ?? "sea", last?.unit ?? "c40")]);
  };
  const remove = (i: number) => push(lines.filter((_, j) => j !== i));

  if (!editable && !lines.length) return null;

  return (
    <div className="rounded-md border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Ship className="h-4 w-4" /> საერთაშორისო ტრანსპორტირება — ტიპი და კონტეინერები
        </div>
        {editable && (
          <Button size="sm" variant="outline" onClick={add}><Plus className="h-4 w-4 mr-1" /> ხაზის დამატება</Button>
        )}
      </div>
      {!lines.length ? (
        <p className="text-xs text-muted-foreground">
          დაამატეთ ტრანსპორტის ხაზი (მაგ. საზღვაო · 40 ფუტიანი × 2 + 20 ფუტიანი × 1) — ჯამი ავტომატურად ჩაიწერება „საერთაშ. ტრანსპ."-ში.
          ხაზების გარეშე ჯამი ხელით შეიყვანება, როგორც აქამდე.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="text-xs">
                <TableHead className="whitespace-nowrap">ტრანსპორტის ტიპი</TableHead>
                <TableHead className="whitespace-nowrap">კონტეინერი / ერთეული</TableHead>
                <TableHead className="whitespace-nowrap text-right">რაოდ.</TableHead>
                <TableHead className="whitespace-nowrap text-right">მოცულობა (მ³/ერთ.)</TableHead>
                <TableHead className="whitespace-nowrap text-right">ფასი ($/ერთ.)</TableHead>
                <TableHead className="whitespace-nowrap text-right">მოცულობა სულ</TableHead>
                <TableHead className="whitespace-nowrap text-right">ჯამი ($)</TableHead>
                {editable && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l, i) => (
                <TableRow key={i}>
                  <TableCell className="p-1 min-w-[130px]">
                    {editable ? (
                      <select className={selCls} value={l.mode} onChange={(e) => update(i, { mode: e.target.value as TransportMode })}>
                        {(Object.keys(TRANSPORT_MODE_LABEL) as TransportMode[]).map((m) => <option key={m} value={m}>{TRANSPORT_MODE_LABEL[m]}</option>)}
                      </select>
                    ) : <span className="text-xs">{TRANSPORT_MODE_LABEL[l.mode]}</span>}
                  </TableCell>
                  <TableCell className="p-1 min-w-[200px]">
                    {editable ? (
                      <select className={selCls} value={l.unit} onChange={(e) => update(i, { unit: e.target.value as TransportUnitType })}>
                        {UNITS_BY_MODE[l.mode].map((u) => (
                          <option key={u} value={u}>{TRANSPORT_UNIT[u].label}{TRANSPORT_UNIT[u].volumeM3 ? ` — ${TRANSPORT_UNIT[u].volumeM3} მ³` : ""}</option>
                        ))}
                      </select>
                    ) : <span className="text-xs">{TRANSPORT_UNIT[l.unit]?.label ?? l.unit}</span>}
                  </TableCell>
                  <TableCell className="p-1 min-w-[70px]">
                    {editable ? <NumberInput value={l.qty} onChange={(v) => update(i, { qty: v })} /> : <div className={"text-right " + computedCls}>{l.qty}</div>}
                  </TableCell>
                  <TableCell className="p-1 min-w-[100px]">
                    {editable ? <NumberInput value={l.volumeM3} onChange={(v) => update(i, { volumeM3: v })} /> : <div className={"text-right " + computedCls}>{fmtM3(l.volumeM3)}</div>}
                  </TableCell>
                  <TableCell className="p-1 min-w-[110px]">
                    {editable ? <NumberInput value={l.pricePerUnit} onChange={(v) => update(i, { pricePerUnit: v })} /> : <div className={"text-right " + computedCls}>{fmtUsd(l.pricePerUnit)}</div>}
                  </TableCell>
                  <TableCell className={"text-right whitespace-nowrap " + computedCls}>{fmtM3(lineVolume(l))}</TableCell>
                  <TableCell className={"text-right whitespace-nowrap " + computedCls}>{fmtUsd(lineTotal(l))}</TableCell>
                  {editable && (
                    <TableCell className="p-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="ხაზის წაშლა" onClick={() => remove(i)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              <TableRow className="bg-muted/30 font-medium">
                <TableCell colSpan={2} className="text-xs">სულ</TableCell>
                <TableCell className="text-right text-xs">{lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)}</TableCell>
                <TableCell />
                <TableCell />
                <TableCell className="text-right whitespace-nowrap">{fmtM3(linesVolume(lines))}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{fmtUsd(linesTotal(lines))}</TableCell>
                {editable && <TableCell />}
              </TableRow>
            </TableBody>
          </Table>
          <p className="text-[11px] text-muted-foreground mt-1">
            მოცულობა — სტანდარტული შიდა მოცულობა (საორიენტაციო), საჭიროებისას შეასწორეთ. საჰაერო ტვირთზე მოცულობა ხელით შეიყვანეთ.
          </p>
        </div>
      )}
    </div>
  );
}
