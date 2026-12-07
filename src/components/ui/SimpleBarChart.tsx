// Small single-series column chart (UC14, UC24). One hue (accent, validated), so no legend:
// the card title names the series. Thin 24px columns, 4px rounded tops, hairline solid grid,
// value labels on caps, hover tooltip. Each page also shows the same numbers in a table.

import { useTheme } from '../../lib/theme'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export function SimpleBarChart({ data, unit = '', height = 220, label }: { data: { name: string; value: number }[]; unit?: string; height?: number; label: string }) {
  const dark = useTheme().theme === 'immersive'
  const c = dark
    ? { grid: '#22304d', axis: '#31415f', tick: '#a4b0c7', tickMuted: '#8a98b4', cursor: 'rgba(106,149,255,0.08)', bar: '#4f80ff', label: '#dbe2ec', tipBg: '#0d1525', tipBorder: '#31415f', tipText: '#f1f5fa' }
    : { grid: '#e2e8f0', axis: '#cbd5e1', tick: '#475569', tickMuted: '#64748b', cursor: '#f1f5f9', bar: '#2557e8', label: '#334155', tipBg: '#ffffff', tipBorder: '#e2e8f0', tipText: '#1e293b' }
  return (
    <figure aria-label={label} className="w-full">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
          <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: c.axis }} tick={{ fill: c.tick, fontSize: 12 }} interval={0} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: c.tickMuted, fontSize: 12 }} width={40} allowDecimals={false} unit={unit} />
          <Tooltip cursor={{ fill: c.cursor }} formatter={(v) => [`${v}${unit}`, label]} contentStyle={{ borderRadius: 6, border: `1px solid ${c.tipBorder}`, background: c.tipBg, color: c.tipText, fontSize: 13 }} />
          <Bar dataKey="value" fill={c.bar} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="top" formatter={(v) => `${v}${unit}`} style={{ fill: c.label, fontSize: 12 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}
