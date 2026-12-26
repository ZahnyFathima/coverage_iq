"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTranslations } from "next-intl";
import { Money } from "@/components/bits";
import { useFormat } from "@/components/format-provider";
export type Flow = { month: string; loaded: number; used: number };
export function FlowChart({ data, dark }: { data: Flow[]; dark?: boolean }) {
  const t = useTranslations("chart"); const f = useFormat();
  const rows = data.map((d) => ({ ...d, label: f.month(`${d.month}T08:00:00Z`) })); const series = [["loaded", dark ? "#FFFFFF" : "#0B0B0C"], ["used", dark ? "#4C8DFF" : "#0047F1"]] as const;
  if (rows.every((r) => r.loaded === 0 && r.used === 0)) return <p className="mt-3 text-muted">{t("empty")}</p>;
  return (<>
    <ul className="mt-3 flex gap-5 text-xs">{series.map(([k, c]) => <li key={k} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: c }} />{t(k)}</li>)}</ul>
    <div className="mt-3 h-52" dir="ltr" aria-hidden><ResponsiveContainer width="100%" height="100%"><BarChart data={rows} barGap={2} barCategoryGap="30%" margin={{ left: 0, right: 0, top: 8 }}>
      <CartesianGrid vertical={false} stroke={dark ? "#26282D" : "#E4E6EA"} /><XAxis dataKey="label" tickLine={false} axisLine={{ stroke: dark ? "#3A3D44" : "#DCDFE3" }} tick={{ fontSize: 11, fill: dark ? "#A7ABB3" : "#565A61" }} reversed={f.ar} /><YAxis orientation={f.ar ? "right" : "left"} width={56} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: dark ? "#A7ABB3" : "#565A61" }} tickFormatter={(v: number) => f.money(Math.round(v), true).replace(/^AED | د\.إ$/g, "")} />
      <Tooltip cursor={{ fill: "rgba(127,127,127,.12)" }} content={({ active, payload }) => active && payload?.length ? <div dir={f.ar ? "rtl" : "ltr"} className="rounded-2xl bg-[#26282D] px-4 py-3 text-xs text-white"><p className="mb-1 font-medium">{payload[0]!.payload.label}</p>{series.map(([k]) => <p key={k} className="flex justify-between gap-4"><span>{t(k)}</span><Money fils={payload[0]!.payload[k]} /></p>)}</div> : null} />
      {series.map(([k, c]) => <Bar key={k} dataKey={k} fill={c} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />)}</BarChart></ResponsiveContainer></div>
    <details className="mt-3"><summary className="cursor-pointer py-2 text-xs text-muted">{t("table")}</summary><table className="w-full text-xs"><thead><tr className="text-start text-muted"><th className="py-1 text-start font-normal">{t("month")}</th>{series.map(([k]) => <th key={k} className="text-end font-normal">{t(k)}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.month} className="border-t border-line"><td className="py-1.5">{r.label}</td><td className="text-end"><Money fils={r.loaded} /></td><td className="text-end"><Money fils={r.used} /></td></tr>)}</tbody></table></details>
  </>);
}
