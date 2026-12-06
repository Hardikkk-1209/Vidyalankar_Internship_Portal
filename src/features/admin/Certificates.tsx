import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { fetchAll, supabase } from '@/lib/supabase';
import { CATEGORIES, norm } from '@/lib/utils';
import type { Achievement, UploadedFile, VerificationStatus } from '@/lib/types';
import { Chips, Pager, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { AchievementReviewCard } from '../mentor/AchievementReview';

type Row = Achievement & { student: { full_name: string; roll_number: string | null; branch: string | null } | null };
const PAGE = 12;

export default function Certificates() {
  const ach = useQuery({ queryKey: ['admin-achievements'], queryFn: () => fetchAll<Row>((a, b) => supabase.from('achievements').select('*, student:profiles!achievements_student_id_fkey(full_name, roll_number, branch)').order('created_at', { ascending: false }).range(a, b)) as Promise<Row[]> });
  const files = useQuery({ queryKey: ['admin-ach-files'], queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').not('achievement_id', 'is', null).order('created_at').range(a, b)) });
  const [status, setStatus] = useState<VerificationStatus | 'all'>('all'); const [cat, setCat] = useState(''); const [term, setTerm] = useState(''); const [page, setPage] = useState(1);
  const byA = useMemo(() => { const m = new Map<string, UploadedFile[]>(); (files.data ?? []).forEach((f) => f.achievement_id && m.set(f.achievement_id, [...(m.get(f.achievement_id) ?? []), f])); return m; }, [files.data]);
  const all = ach.data ?? [];
  const count = (s: VerificationStatus) => all.filter((a) => a.verification_status === s).length;
  const rows = useMemo(() => { const t = norm(term); return all.filter((a) => (status === 'all' || a.verification_status === status) && (!cat || a.category === cat) && (!t || [a.title, a.organisation, a.student?.full_name, a.student?.roll_number].some((x) => norm(x).includes(t)))); }, [all, status, cat, term]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)); const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  return (
    <div className="page">
      <div className="page-head"><div><h2>Certificates &amp; achievements</h2><p>Everything students have uploaded. Verification is done by each student’s mentor; you can view and download.</p></div></div>
      <Chips value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'all', label: 'All', count: all.length }, { value: 'pending', label: 'Pending', count: count('pending') }, { value: 'verified', label: 'Verified', count: count('verified') }, { value: 'clarification', label: 'Clarification', count: count('clarification') }, { value: 'rejected', label: 'Rejected', count: count('rejected') }]} />
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} placeholder="Search title, organisation or student" aria-label="Search certificates" /></label>
        <select className="select" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
      </div>
      {ach.isLoading ? <SkeletonList n={4} /> : ach.error ? <ErrorState error={ach.error} onRetry={() => ach.refetch()} /> : rows.length === 0 ? <div className="card"><EmptyState kind="files" title="Nothing here" text="No certificates match these filters." /></div> : (
        <div className="gallery">{shown.map((a) => <AchievementReviewCard key={a.id} a={a} files={byA.get(a.id) ?? []} studentName={a.student?.full_name} readOnly />)}</div>)}
      <Pager page={page} pages={pages} onPage={setPage} total={rows.length} label="items" />
    </div>
  );
}
