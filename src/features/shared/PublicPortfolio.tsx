import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { categoryLabel, fmtDate } from '@/lib/utils';
import { Badge, Skeleton } from '@/components/ui/primitives';
import { LogoMark } from '@/components/ui/Illustrations';

interface Pub {
  student: { full_name: string; branch: string | null };
  internship: { company_name: string; domain: string; start_date: string; end_date: string } | null;
  skills: string[];
  achievements: { title: string; category: string; organisation: string; achieved_on: string; description: string }[];
}

/** Opt-in, read-only portfolio. Limited fields only — no documents, feedback or roll number. */
export default function PublicPortfolio() {
  const { token } = useParams();
  const r = useQuery({ queryKey: ['public-portfolio', token], retry: false, queryFn: async () => {
    const { data, error } = await supabase.rpc('get_public_portfolio', { p_token: token });
    if (error) throw error; return data as Pub | null;
  } });
  const d = r.data;
  const skills = [...new Set((d?.skills ?? []).flatMap((s) => s.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean)))];
  return (
    <div className="center-screen" style={{ alignItems: 'start' }}>
      <div className="portfolio-sheet" style={{ width: 'min(860px,100%)' }}>
        <div className="row" style={{ marginBottom: 22 }}><LogoMark size={34} /><div><b>VIT Portal</b><div className="xs faint">Vidyalankar Institute of Technology · shared portfolio</div></div></div>
        {r.isLoading ? <div className="stack"><Skeleton h={90} r={20} /><Skeleton h={120} r={20} /></div> : !d ? (
          <div className="center stack" style={{ padding: 30 }}><h2>This portfolio isn’t available</h2><p className="muted">The link may be wrong, or the student has turned sharing off.</p></div>
        ) : (
          <div className="stack-lg">
            <div className="portfolio-band"><div className="grow"><h2>{d.student.full_name}</h2><p>{d.student.branch}</p></div></div>
            {d.internship && <section><h3 style={{ marginBottom: 8 }}>Internship</h3><p><b>{d.internship.company_name}</b> · {d.internship.domain}</p><p className="muted small">{fmtDate(d.internship.start_date)} – {fmtDate(d.internship.end_date)}</p></section>}
            {skills.length > 0 && <section><h3 style={{ marginBottom: 10 }}>Skills</h3><div className="chips">{skills.slice(0, 40).map((s) => <span className="tag" key={s}>{s}</span>)}</div></section>}
            <section><h3 style={{ marginBottom: 10 }}>Verified achievements</h3>
              {d.achievements.length === 0 ? <p className="muted">None yet.</p> : <div className="grid auto">{d.achievements.map((a, i) => (
                <div key={i} className="card tight flat"><span className="tag">{categoryLabel(a.category)}</span><h4 style={{ margin: '10px 0 4px' }}>{a.title}</h4><div className="small muted">{[a.organisation, fmtDate(a.achieved_on)].filter(Boolean).join(' · ')}</div>{a.description && <p className="small" style={{ marginTop: 8 }}>{a.description}</p>}<div style={{ marginTop: 8 }}><Badge tone="b-ok">Verified by mentor</Badge></div></div>
              ))}</div>}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
