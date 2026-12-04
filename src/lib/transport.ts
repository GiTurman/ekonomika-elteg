import type { TransportLine, TransportMode, TransportUnitType } from "./econ-types";

// საერთაშორისო ტრანსპორტირების დეტალიზაცია: ტრანსპორტის ტიპი + ერთეული
// (კონტეინერი/ტრაილერი/ვაგონი/საჰაერო ტვირთი), რაოდენობა, მოცულობა (მ³) და ფასი.
// ხაზების ჯამი = project.intTransportTotal (ნაწილდება ქარხნული ფასის წილით).

export const TRANSPORT_MODE_LABEL: Record<TransportMode, string> = {
  sea: "საზღვაო",
  road: "სახმელეთო",
  rail: "სარკინიგზო",
  air: "საჰაერო",
};

// შიდა მოცულობა (მ³) — სტანდარტული საორიენტაციო მნიშვნელობები, ხაზზე შესწორებადია.
export const TRANSPORT_UNIT: Record<TransportUnitType, { label: string; short: string; volumeM3: number }> = {
  c20:     { label: "20 ფუტიანი კონტეინერი",        short: "20'",       volumeM3: 33.2 },
  c40:     { label: "40 ფუტიანი კონტეინერი",        short: "40'",       volumeM3: 67.7 },
  c40hc:   { label: "40 ფუტიანი HC (მაღალი)",       short: "40' HC",    volumeM3: 76.4 },
  c45hc:   { label: "45 ფუტიანი HC (მაღალი)",       short: "45' HC",    volumeM3: 86.0 },
  trailer: { label: "ტენტიანი ტრაილერი (13.6 მ)",   short: "ტრაილერი",  volumeM3: 86.0 },
  wagon:   { label: "დახურული ვაგონი",              short: "ვაგონი",    volumeM3: 120.0 },
  cargo:   { label: "საჰაერო ტვირთი",               short: "საჰაერო",   volumeM3: 0 },
};

// რომელი ერთეული რომელ ტრანსპორტზეა დასაშვები
export const UNITS_BY_MODE: Record<TransportMode, TransportUnitType[]> = {
  sea:  ["c20", "c40", "c40hc", "c45hc"],
  road: ["c20", "c40", "c40hc", "trailer"],
  rail: ["c20", "c40", "c40hc", "wagon"],
  air:  ["cargo"],
};

export function newTransportLine(mode: TransportMode = "sea", unit: TransportUnitType = "c40"): TransportLine {
  return { mode, unit, qty: 1, volumeM3: TRANSPORT_UNIT[unit].volumeM3, pricePerUnit: 0 };
}

export const lineTotal = (l: TransportLine) => (Number(l.qty) || 0) * (Number(l.pricePerUnit) || 0);
export const lineVolume = (l: TransportLine) => (Number(l.qty) || 0) * (Number(l.volumeM3) || 0);
export const linesTotal = (ls: TransportLine[] = []) => ls.reduce((s, l) => s + lineTotal(l), 0);
export const linesVolume = (ls: TransportLine[] = []) => ls.reduce((s, l) => s + lineVolume(l), 0);

// მოკლე აღწერა: „2×40' + 1×20' (საზღვაო) · 168.6 მ³"
export function linesSummary(ls: TransportLine[] = []): string {
  if (!ls.length) return "";
  const parts = ls.map((l) => `${l.qty}×${TRANSPORT_UNIT[l.unit]?.short ?? l.unit} (${TRANSPORT_MODE_LABEL[l.mode] ?? l.mode})`);
  const vol = linesVolume(ls);
  return parts.join(" + ") + (vol ? ` · ${vol.toFixed(1)} მ³` : "");
}
