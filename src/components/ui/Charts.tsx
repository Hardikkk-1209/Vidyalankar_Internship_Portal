import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts';

const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
export const chartColor = (i: number) => COLORS[i % COLORS.length];
const tip = { contentStyle: { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)', boxShadow: 'var(--shadow-md)', fontSize: 13 }, cursor: { fill: 'var(--hover)' } };
const axis = { stroke: 'var(--line)', tick: { fill: 'var(--ink-3)', fontSize: 12 }, tickLine: false } as const;

export interface Datum { label: string; value: number }

export function BarsChart({ data, horizontal, small, color = 'var(--c1)' }: { data: Datum[]; horizontal?: boolean; small?: boolean; color?: string }) {
  return (
    <div className={`chart-box ${small ? 'sm' : ''}`}>
      <ResponsiveContainer>
        <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: horizontal ? 24 : -16, right: 8, top: 6 }}>
          <CartesianGrid stroke="var(--grid)" vertical={!horizontal} horizontal={horizontal ? false : true} strokeDasharray="3 5" />
          {horizontal ? <><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="label" width={118} {...axis} /></> : <><XAxis dataKey="label" interval={0} {...axis} /><YAxis allowDecimals={false} {...axis} /></>}
          <Tooltip {...tip} />
          <Bar dataKey="value" name="Students" fill={color} radius={horizontal ? [0, 8, 8, 0] : [8, 8, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StackedBars({ data, keys }: { data: Record<string, string | number>[]; keys: { key: string; name: string; color: string }[] }) {
  return (
    <div className="chart-box">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: -16, right: 8, top: 6 }}>
          <CartesianGrid stroke="var(--grid)" vertical={false} strokeDasharray="3 5" />
          <XAxis dataKey="label" interval={0} {...axis} /><YAxis allowDecimals={false} {...axis} />
          <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)' }} />
          {keys.map((k, i) => <Bar key={k.key} dataKey={k.key} name={k.name} stackId="a" fill={k.color} radius={i === keys.length - 1 ? [8, 8, 0, 0] : 0} maxBarSize={36} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ data, small }: { data: Datum[]; small?: boolean }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ width: small ? 150 : 190, height: small ? 150 : 190, position: 'relative', flex: 'none' }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="100%" paddingAngle={data.length > 1 ? 3 : 0} stroke="none" cornerRadius={6}>
              {data.map((_, i) => <Cell key={i} fill={chartColor(i)} />)}
            </Pie>
            <Tooltip {...tip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="ring-label" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}><div className="center"><b style={{ fontSize: 24 }}>{total}</b><div className="xs faint">total</div></div></div>
      </div>
      <div className="legend-list grow" style={{ minWidth: 150 }}>
        {data.map((d, i) => <div key={d.label}><i style={{ background: chartColor(i) }} /><span className="truncate">{d.label}</span><span>{d.value}</span></div>)}
      </div>
    </div>
  );
}

export function TrendChart({ data, color = 'var(--c1)', name = 'Count' }: { data: Datum[]; color?: string; name?: string }) {
  return (
    <div className="chart-box sm">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: -16, right: 8, top: 6 }}>
          <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid stroke="var(--grid)" vertical={false} strokeDasharray="3 5" />
          <XAxis dataKey="label" {...axis} /><YAxis allowDecimals={false} {...axis} />
          <Tooltip {...tip} />
          <Area type="monotone" dataKey="value" name={name} stroke={color} strokeWidth={3} fill="url(#g1)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export { LineChart, Line };
