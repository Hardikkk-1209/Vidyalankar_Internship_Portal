import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { downloadCsv } from '@/lib/csv';
import { fmtDateTime, norm } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Pager, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { actionLabel, useAudit } from './data';

const PAGE = 20;
const detail = (d: Record<string, unknown>) => Object.entries(d ?? {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ');

export default function Audit() {
  const res = useAudit(500); const [term, setTerm] = useState(''); const [action, setAction] = useState(''); const [page, setPage] = useState(1);
  const logs = res.data?.logs ?? []; const names = res.data?.names ?? {};
  const actions = useMemo(() => [...new Set(logs.map((l) => l.action))].sort(), [logs]);
  const rows = useMemo(() => { const t = norm(term); return logs.filter((l) => (!action || l.action === action) && (!t || [l.action, l.entity_type, l.actor_id && names[l.actor_id], detail(l.details)].some((x) => norm(x).includes(t)))); }, [logs, term, action, names]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  return (
    <div className="page">
      <div className="page-head"><div><h2>Audit logs</h2><p>A tamper-resistant record of administrative and review actions. Showing the latest 500 events.</p></div>
        <Button variant="soft" size="sm" icon={<Download />} disabled={!rows.length} onClick={() => downloadCsv(rows, [{ header: 'When', value: (l) => l.created_at }, { header: 'Actor', value: (l) => (l.actor_id && names[l.actor_id]) || 'System' }, { header: 'Action', value: (l) => l.action }, { header: 'Entity', value: (l) => l.entity_type }, { header: 'Details', value: (l) => detail(l.details) }], 'audit-logs.csv')}>Export CSV</Button></div>
      <div className="toolbar"><label className="search"><Search size={17} /><input value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} placeholder="Search actor, action or details" aria-label="Search audit logs" /></label>
        <select className="select" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Action"><option value="">All actions</option>{actions.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}</select></div>
      {res.isLoading ? <SkeletonList n={6} /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : rows.length === 0 ? <div className="card"><EmptyState kind="search" title="No events" text="Nothing matches these filters." /></div> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>
          {shown.map((l) => <tr key={l.id}><td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(l.created_at)}</td><td>{(l.actor_id && names[l.actor_id]) || 'System'}</td><td><b>{actionLabel(l.action)}</b></td><td className="muted">{l.entity_type}</td><td className="muted small" style={{ maxWidth: 420, wordBreak: 'break-word' }}>{detail(l.details) || '—'}</td></tr>)}
        </tbody></table></div>)}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="events" />
    </div>
  );
}
