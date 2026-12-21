import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown } from "lucide-react";

// მრავლობითი არჩევანი (checkbox-ებით). ცარიელი არჩევანი = „ყველა".
export type MultiOption = { value: string; label: string };

export function MultiSelect({
  options, selected, onChange, allLabel = "ყველა", className = "", width = "w-48",
}: {
  options: MultiOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  allLabel?: string;
  className?: string;
  width?: string;
}) {
  const sel = new Set(selected);
  const toggle = (v: string) => {
    const n = new Set(sel);
    if (n.has(v)) n.delete(v); else n.add(v);
    // ორიგინალური თანმიმდევრობით
    onChange(options.map((o) => o.value).filter((x) => n.has(x)));
  };
  const labels = options.filter((o) => sel.has(o.value)).map((o) => o.label);
  const text = labels.length === 0 ? allLabel : labels.length <= 2 ? labels.join(", ") : `${labels.length} არჩეული`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button"
          className={"inline-flex items-center justify-between gap-2 h-9 px-3 rounded-md border border-input bg-background text-sm text-left " + width + " " + className}>
          <span className="truncate">{text}</span>
          <ChevronDown className="h-4 w-4 opacity-60 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1">
        <button type="button" onClick={() => onChange([])}
          className={"w-full flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted " + (selected.length === 0 ? "font-semibold" : "")}>
          <Checkbox checked={selected.length === 0} className="pointer-events-none" /> {allLabel}
        </button>
        <div className="my-1 border-t" />
        <div className="max-h-64 overflow-y-auto">
          {options.map((o) => (
            <button type="button" key={o.value} onClick={() => toggle(o.value)}
              className="w-full flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <Checkbox checked={sel.has(o.value)} className="pointer-events-none" /> {o.label}
            </button>
          ))}
          {options.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">ვარიანტი არ არის</div>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
