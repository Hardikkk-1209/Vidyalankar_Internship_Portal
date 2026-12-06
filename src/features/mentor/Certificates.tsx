import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { fetchAll, supabase } from '@/lib/supabase';
import { norm, categoryLabel, CATEGORIES } from '@/lib/utils';
import type { UploadedFile, VerificationStatus } from '@/lib/types';
import { Chips, SkeletonList } from '@/components/ui/primitives';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { AchievementReviewCard } from './AchievementReview';
import { useStudentAchievements } from './data';

export default function MentorCertificates() {
  const [sp] = useSearchParams();
  const list = useStudentAchievements();
  const files = useQuery({ queryKey: ['mentor-ach-files'], queryFn: () => fetchAll<UploadedFile>((a, b) => supabase.from('uploaded_files').select('*').eq('kind', 'achievement').order('created_at').range(a, b)) });
  const [status, setStatus] = useState<'all' | VerificationStatus>('pending'); const [cat, setCat] = useState('all'); const [term, setTerm] = useState(sp.get('q') ?? '');
  const byA = useMemo(() => { const m = new Map<string, UploadedFile[]>(); (files.data ?? []).forEach((f) => f.achievement_id && m.set(f.achievement_id, [...(m.get(f.achievement_id) ?? []), f])); return m; }, [files.data]);
  const all = list.data ?? [];
  const count = (s: VerificationStatus) => all.filter((a) => a.verification_status === s).length;
  const rows = all.filter((a) => (status === 'all' || a.verification_status === status) && (cat === 'all' || a.category === cat) && (!norm(term) || [a.title, a.organisation, a.student?.full_name, a.student?.roll_number].some((x) => norm(x).includes(norm(term)))));

  return (
    <div className="page">
      <div className="page-head"><div><h2>Certificates</h2><p>Verify, reject or ask for clarification. The original upload and every decision are preserved.</p></div></div>
      <div className="toolbar">
        <label className="search"><Search size={17} /><input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search title, organisation or student" aria-label="Search certificates" /></label>
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="all">All categories</option>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{categoryLabel(c.value)}</option>)}</select>
      </div>
      <Chips value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Awaiting verification', count: count('pending') }, { value: 'clarification', label: 'Clarification requested', count: count('clarification') }, { value: 'verified', label: 'Verified', count: count('verified') }, { value: 'rejected', label: 'Rejected', count: count('rejected') }, { value: 'all', label: 'All', count: all.length }]} />
      {list.isLoading ? <SkeletonList n={3} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : rows.length === 0 ? (
        <div className="card"><EmptyState kind="files" title={status === 'pending' && !term ? 'No certificates waiting' : 'Nothing to show'} text="Certificates and achievements uploaded by your students appear here." /></div>
      ) : <div className="gallery">{rows.map((a) => <AchievementReviewCard key={a.id} a={a} files={byA.get(a.id) ?? []} studentName={a.student?.full_name} />)}</div>}
    </div>
  );
}
