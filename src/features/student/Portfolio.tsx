import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Download, Globe, Lock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { friendlyError, q, supabase } from '@/lib/supabase';
import { loadPortfolio, type PortfolioData } from '@/lib/portfolio';
import { downloadBlob } from '@/lib/csv';
import { categoryLabel, durationLabel, fmtDate, REVIEW_LABEL, REVIEW_TONE, VERIFY_LABEL, VERIFY_TONE, WEEKLY_LABEL, WEEKLY_TONE } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Alert, Avatar, Badge, KV, SkeletonList, Switch } from '@/components/ui/primitives';
import { EmptyState } from '@/components/ui/EmptyState';

export function PortfolioView({ d }: { d: PortfolioData }) {
  const { profile: p, internship: i } = d;
  const skills = [...new Set(d.weekly.flatMap((w) => w.skills_learned.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean)))];
  const fb = d.reviews.filter((r) => r.feedback);
  return (
    <div className="stack-lg">
      <div className="portfolio-band">
        <Avatar name={p.full_name} id={p.id} size="lg" />
        <div className="grow"><h2>{p.full_name}</h2><p>{[p.branch, p.roll_number && `Roll ${p.roll_number}`, p.email].filter(Boolean).join(' · ')}</p></div>
        <div className="small" style={{ opacity: .85, textAlign: 'right' }}>Vidyalankar Institute of Technology<br />Internship & Achievement Portfolio</div>
      </div>

      <section><div className="section-title"><h3>Internship</h3>{i && <Badge tone="b-brand">{d.weekly.filter((w) => w.status === 'reviewed').length} of {d.weekly.length} reports reviewed</Badge>}</div>
        {i ? <KV items={[['Company', i.company_name], ['Domain', i.domain], ['Mentor', d.mentor ? `${d.mentor.full_name} (${d.mentor.email})` : `${i.mentor_name} — awaiting confirmation`], ['Duration', `${fmtDate(i.start_date)} – ${fmtDate(i.end_date)} · ${durationLabel(i.start_date, i.end_date)}`]]} /> : <p className="muted">No internship registered yet.</p>}
      </section>

      <section><div className="section-title"><h3>Weekly reports</h3><span className="muted small">{d.weekly.length} submitted</span></div>
        {d.weekly.length === 0 ? <p className="muted">No weekly updates submitted yet.</p> : (
          <div className="table-wrap"><table className="tbl"><thead><tr><th>Week</th><th>Status</th><th>Work completed</th><th>Skills</th></tr></thead><tbody>
            {d.weekly.map((w) => <tr key={w.id}><td className="strong" style={{ whiteSpace: 'nowrap' }}>M{w.month_no} · W{w.week_no}</td><td><Badge tone={WEEKLY_TONE[w.status]}>{WEEKLY_LABEL[w.status]}</Badge></td><td style={{ maxWidth: 380 }}>{w.work_completed.slice(0, 160)}{w.work_completed.length > 160 ? '…' : ''}</td><td className="muted">{w.skills_learned.slice(0, 80) || '—'}</td></tr>)}
          </tbody></table></div>
        )}
      </section>

      {skills.length > 0 && <section><div className="section-title"><h3>Skills learned</h3></div><div className="chips">{skills.slice(0, 40).map((s) => <span key={s} className="tag">{s}</span>)}</div></section>}

      <section><div className="section-title"><h3>Certificates & achievements</h3><span className="muted small">{d.achievements.length} total</span></div>
        {d.achievements.length === 0 ? <p className="muted">No achievements recorded yet.</p> : (
          <div className="grid auto">{d.achievements.map((a) => (
            <div key={a.id} className="card tight flat"><div className="spread"><span className="tag">{categoryLabel(a.category)}</span><Badge tone={VERIFY_TONE[a.verification_status]}>{VERIFY_LABEL[a.verification_status]}</Badge></div>
              <h4 style={{ margin: '10px 0 4px' }}>{a.title}</h4><div className="small muted">{[a.organisation, fmtDate(a.achieved_on)].filter(Boolean).join(' · ')}</div>
              <div className="xs faint" style={{ marginTop: 6 }}>{d.files.filter((f) => f.achievement_id === a.id).length} document(s)</div></div>
          ))}</div>
        )}
      </section>

      <section><div className="section-title"><h3>Mentor feedback</h3></div>
        {fb.length === 0 ? <p className="muted">No written feedback yet.</p> : <div className="stack-sm">{fb.slice(-6).reverse().map((r) => (
          <div key={r.id} className="quote"><div className="row small" style={{ gap: 8, marginBottom: 4 }}><b>{d.mentorNames[r.mentor_id] ?? 'Mentor'}</b><Badge tone={REVIEW_TONE[r.status]} plain>{REVIEW_LABEL[r.status]}</Badge><span className="faint">{fmtDate(r.created_at)}</span></div><div className="pre">{r.feedback}</div></div>
        ))}</div>}
      </section>
    </div>
  );
}

export default function Portfolio() {
  const { profile, refreshProfile } = useAuth(); const toast = useToast();
  const data = useQuery({ queryKey: ['portfolio', profile!.id], queryFn: () => loadPortfolio(profile!.id) });
  const allow = useQuery({ queryKey: ['allow-public'], queryFn: async () => { const r = (await q(supabase.from('app_settings').select('value').eq('key', 'allow_public_portfolios').maybeSingle())) as { value: boolean } | null; return r?.value === true; } });
  const [busy, setBusy] = useState(false); const [sharing, setSharing] = useState(false);

  const pdf = async () => {
    if (!data.data) return; setBusy(true);
    try { const { buildPortfolioPdf } = await import('@/lib/pdf'); downloadBlob(await buildPortfolioPdf(data.data), `VIT-Portfolio-${(profile!.roll_number || profile!.full_name).replace(/\W+/g, '_')}.pdf`); toast.success('Portfolio PDF downloaded'); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  };
  const toggle = async (on: boolean) => {
    setSharing(true);
    try { const { error } = await supabase.rpc('set_portfolio_sharing', { p_enabled: on, p_regenerate: false }); if (error) throw error; await refreshProfile(); toast.success(on ? 'Public link enabled' : 'Your portfolio is private again'); }
    catch (e) { toast.error(friendlyError(e)); } finally { setSharing(false); }
  };
  const link = profile?.portfolio_token ? `${window.location.origin}/p/${profile.portfolio_token}` : '';

  return (
    <div className="page" style={{ maxWidth: 1000 }}>
      <div className="page-head">
        <div><h2>My portfolio</h2><p>Built automatically from your internship, reports, certificates and mentor feedback. Always private unless you choose otherwise.</p></div>
        <Button icon={<Download />} loading={busy} onClick={pdf} disabled={!data.data}>Download PDF</Button>
      </div>

      <div className="card">
        <div className="spread" style={{ flexWrap: 'wrap' }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span className="notif-ico" style={{ width: 42, height: 42 }}>{profile?.portfolio_shared ? <Globe size={19} /> : <Lock size={19} />}</span>
            <div><b>{profile?.portfolio_shared ? 'Public link is on' : 'Private (only you and your mentor)'}</b>
              <p className="muted small" style={{ maxWidth: 520 }}>{allow.data ? 'You can share a read-only link with limited details: your name, branch, internship, skills and verified achievements. Documents, feedback and roll number are never included.' : 'Public sharing is switched off by the college, so your portfolio stays private.'}</p></div>
          </div>
          <Switch checked={!!profile?.portfolio_shared} onChange={toggle} label="Share public link" disabled={sharing || (!allow.data && !profile?.portfolio_shared)} />
        </div>
        {profile?.portfolio_shared && link && (
          <div className="row" style={{ marginTop: 14 }}>
            <input className="input" readOnly value={link} aria-label="Public portfolio link" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="soft" icon={<Copy />} onClick={() => navigator.clipboard.writeText(link).then(() => toast.success('Link copied'))}>Copy</Button>
          </div>
        )}
      </div>

      <div className="portfolio-sheet">
        {data.isLoading ? <SkeletonList n={4} /> : data.error ? <Alert kind="bad">{friendlyError(data.error)}</Alert> : data.data ? <PortfolioView d={data.data} /> : <EmptyState title="Nothing to show yet" />}
      </div>
    </div>
  );
}
