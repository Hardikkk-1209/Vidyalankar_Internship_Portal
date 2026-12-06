import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Award, CalendarCheck2, GraduationCap, Search, UserCheck, Building2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useDebounced, useOutside } from '@/lib/hooks';
import { categoryLabel, safeTerm, WEEKLY_LABEL } from '@/lib/utils';
import type { Role } from '@/lib/types';

interface Hit { icon: React.ReactNode; title: string; sub?: string; to: string }
interface Group { name: string; hits: Hit[] }

const like = (cols: string[], t: string) => cols.map((c) => `${c}.ilike.%${t}%`).join(',');

async function run(role: Role, raw: string): Promise<Group[]> {
  const t = safeTerm(raw);
  if (t.length < 2) return [];
  const groups: Group[] = [];
  if (role === 'student') {
    const [w, a] = await Promise.all([
      supabase.from('weekly_updates').select('id, month_no, week_no, status, work_completed').or(like(['work_completed', 'tasks_performed', 'skills_learned', 'challenges'], t)).limit(5),
      supabase.from('achievements').select('id, title, category, organisation').or(like(['title', 'organisation', 'description'], t)).limit(5),
    ]);
    groups.push({ name: 'Weekly reports', hits: (w.data ?? []).map((r) => ({ icon: <CalendarCheck2 size={16} />, title: `Month ${r.month_no}, Week ${r.week_no}`, sub: `${WEEKLY_LABEL[r.status as keyof typeof WEEKLY_LABEL]} · ${r.work_completed.slice(0, 60)}`, to: `/student/weekly?week=${r.id}` })) });
    groups.push({ name: 'Certificates & achievements', hits: (a.data ?? []).map((r) => ({ icon: <Award size={16} />, title: r.title, sub: `${categoryLabel(r.category)}${r.organisation ? ' · ' + r.organisation : ''}`, to: `/student/achievements?q=${encodeURIComponent(r.title)}` })) });
  } else if (role === 'mentor') {
    const [s, w] = await Promise.all([
      supabase.from('student_directory').select('student_id, full_name, roll_number, company_name, branch').or(like(['full_name', 'roll_number', 'company_name', 'branch'], t)).limit(6),
      supabase.from('weekly_updates').select('id, month_no, week_no, student:profiles!weekly_student_fk(full_name)').or(like(['work_completed', 'tasks_performed', 'skills_learned'], t)).limit(5),
    ]);
    groups.push({ name: 'Students', hits: (s.data ?? []).map((r) => ({ icon: <GraduationCap size={16} />, title: r.full_name, sub: [r.roll_number, r.company_name, r.branch].filter(Boolean).join(' · '), to: `/mentor/students/${r.student_id}` })) });
    groups.push({ name: 'Submissions', hits: (w.data ?? []).map((r) => ({ icon: <CalendarCheck2 size={16} />, title: `${(r.student as unknown as { full_name: string } | null)?.full_name ?? 'Student'} — Month ${r.month_no}, Week ${r.week_no}`, to: `/mentor/review/${r.id}` })) });
  } else {
    const [s, m, a, c] = await Promise.all([
      supabase.from('student_directory').select('student_id, full_name, roll_number, company_name, email').or(like(['full_name', 'roll_number', 'email'], t)).limit(5),
      supabase.from('profiles').select('id, full_name, email, department').eq('role', 'mentor').or(like(['full_name', 'email', 'department'], t)).limit(4),
      supabase.from('achievements').select('id, title, organisation').or(like(['title', 'organisation'], t)).limit(4),
      supabase.from('student_directory').select('student_id, full_name, company_name, domain').not('internship_id', 'is', null).or(like(['company_name', 'domain'], t)).limit(4),
    ]);
    groups.push({ name: 'Students', hits: (s.data ?? []).map((r) => ({ icon: <GraduationCap size={16} />, title: r.full_name, sub: [r.roll_number, r.email].filter(Boolean).join(' · '), to: `/admin/students?open=${r.student_id}` })) });
    groups.push({ name: 'Mentors', hits: (m.data ?? []).map((r) => ({ icon: <UserCheck size={16} />, title: r.full_name, sub: [r.department, r.email].filter(Boolean).join(' · '), to: `/admin/faculty?q=${encodeURIComponent(r.email)}` })) });
    groups.push({ name: 'Companies & internships', hits: (c.data ?? []).map((r) => ({ icon: <Building2 size={16} />, title: r.company_name ?? '', sub: `${r.full_name} · ${r.domain}`, to: `/admin/records?q=${encodeURIComponent(r.company_name ?? '')}` })) });
    groups.push({ name: 'Achievements', hits: (a.data ?? []).map((r) => ({ icon: <Award size={16} />, title: r.title, sub: r.organisation, to: `/admin/certificates?q=${encodeURIComponent(r.title)}` })) });
  }
  return groups.filter((g) => g.hits.length);
}

export function GlobalSearch() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const debounced = useDebounced(term, 250);
  useOutside(ref, () => setOpen(false), open);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    if (safeTerm(debounced).length < 2) { setGroups([]); return; }
    setBusy(true);
    run(profile.role, debounced).then((g) => { if (alive) setGroups(g); }).catch(() => alive && setGroups([])).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [debounced, profile]);

  const placeholder = profile?.role === 'student' ? 'Search reports & certificates…' : profile?.role === 'mentor' ? 'Search students, roll numbers, companies…' : 'Search students, mentors, companies…';
  const go = (to: string) => { setOpen(false); setTerm(''); nav(to); };

  return (
    <div className="search-wrap" ref={ref}>
      <label className="search" role="search">
        <Search size={18} />
        <input value={term} onChange={(e) => { setTerm(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={placeholder} aria-label="Search" />
      </label>
      {open && safeTerm(term).length >= 2 && (
        <div className="search-pop" role="listbox">
          {busy && !groups.length && <p className="muted small" style={{ padding: 14 }}>Searching…</p>}
          {!busy && !groups.length && <p className="muted small" style={{ padding: 14 }}>No matches for “{term}”.</p>}
          {groups.map((g) => (
            <div key={g.name}>
              <div className="search-group">{g.name}</div>
              {g.hits.map((h, i) => (
                <button key={i} className="search-hit" onClick={() => go(h.to)}>
                  <span className="notif-ico" style={{ width: 32, height: 32, borderRadius: 10 }}>{h.icon}</span>
                  <span style={{ minWidth: 0 }}><b className="truncate" style={{ display: 'block', fontSize: 13.5 }}>{h.title}</b>{h.sub && <span className="xs muted truncate" style={{ display: 'block' }}>{h.sub}</span>}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
