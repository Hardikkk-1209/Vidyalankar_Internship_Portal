import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addMonths } from 'date-fns';
import { supabase, friendlyError } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Button';
import { Combobox, type ComboOption } from '@/components/ui/Combobox';
import { Alert, SelectField, TextField } from '@/components/ui/primitives';
import { isoDay } from '@/lib/utils';
import { uploadStudentFile } from '@/lib/files';
import type { Internship, MentorAssignment } from '@/lib/types';
import { useDepartments, useFaculty, useMyFiles } from './data';
import { OfferLetterField } from './OfferLetterField';

/**
 * Internship registration. The department is a fixed list; the mentor dropdown only ever
 * contains faculty of that department (the database enforces this again on save).
 */
export function InternshipForm({ internship, onDone, onCancel }: { internship?: Internship | null; onDone?: () => void; onCancel?: () => void }) {
  const { profile, refreshProfile } = useAuth();
  const toast = useToast(); const qc = useQueryClient();
  const depts = useDepartments();
  const myFiles = useMyFiles();
  const storedOffer = (myFiles.data ?? []).find((x) => x.kind === 'offer_letter');
  const [offerFile, setOfferFile] = useState<File | null>(null);
  const [f, setF] = useState({
    full_name: profile?.full_name ?? '', roll_number: profile?.roll_number ?? '',
    department: internship?.department_code ?? '', faculty_id: internship?.faculty_id ?? '',
    company_name: internship?.company_name ?? '', domain: internship?.domain ?? '',
    start_date: internship?.start_date ?? '', end_date: internship?.end_date ?? '',
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ assignment: MentorAssignment | null; mentor: string } | undefined>(undefined);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const faculty = useFaculty(f.department, internship?.faculty_id);
  const options = useMemo<ComboOption[]>(() => (faculty.data ?? [])
    .filter((x) => x.department_code === f.department || x.id === f.faculty_id)
    .map((x) => ({ value: x.id, label: x.full_name, disabled: !x.is_available && x.id !== internship?.faculty_id,
      hint: !x.is_available ? `Unavailable${x.availability_note ? ` — ${x.availability_note}` : ''}` : x.department_code !== f.department ? `Assigned by admin (${x.department_code})` : undefined })), [faculty.data, f.department, f.faculty_id, internship?.faculty_id]);

  const changeDepartment = (code: string) => {
    setF((s) => ({ ...s, department: code, faculty_id: '' }));      // a new department always clears the mentor
    setErrs((e) => ({ ...e, department: '', faculty_id: '' }));
  };

  const validate = () => {
    const v: Record<string, string> = {};
    if (f.full_name.trim().length < 2) v.full_name = 'Enter your full name.';
    if (!f.department) v.department = 'Select your branch.';
    if (!f.roll_number.trim()) v.roll_number = 'Enter your roll number.';
    if (!f.company_name.trim()) v.company_name = 'Enter the company name.';
    if (!f.domain.trim()) v.domain = 'Enter the internship domain.';
    if (f.department && !f.faculty_id) v.faculty_id = 'Select your faculty mentor.';
    if (!f.start_date) v.start_date = 'Choose a start date.';
    if (!f.end_date) v.end_date = 'Choose an end date.';
    if (f.start_date && f.end_date && f.end_date < f.start_date) v.end_date = 'End date must be after the start date.';
    setErrs(v); return Object.keys(v).length === 0;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || !profile) return;
    setBusy(true);
    try {
      const p = await supabase.from('profiles').update({ full_name: f.full_name.trim(), branch: f.department, roll_number: f.roll_number.trim() }).eq('id', profile.id);
      if (p.error) throw p.error;
      const payload = { company_name: f.company_name, domain: f.domain, start_date: f.start_date, end_date: f.end_date, department_code: f.department, faculty_id: f.faculty_id };
      const r = internship
        ? await supabase.from('student_internships').update(payload).eq('id', internship.id).select('id').single()
        : await supabase.from('student_internships').insert({ ...payload, student_id: profile.id }).select('id').single();
      if (r.error) throw r.error;
      // The offer letter is optional; if its upload fails the internship is still saved.
      let offerFailed = false;
      if (offerFile && !storedOffer) {
        try {
          await uploadStudentFile({ file: offerFile, bucket: 'student-certificates', ownerId: profile.id, kind: 'offer_letter', parent: { internship_id: (r.data as { id: string }).id } });
          setOfferFile(null);
        } catch (x) { offerFailed = true; toast.error(`Internship saved, but the offer letter could not be uploaded: ${friendlyError(x)}`); }
      }
      await refreshProfile();
      await Promise.all(['internship', 'my-mentor', 'weekly', 'files'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      const { data } = await supabase.from('mentor_assignments').select('*').eq('student_id', profile.id).in('status', ['active', 'pending']).maybeSingle();
      setResult({ assignment: (data as MentorAssignment | null) ?? null, mentor: options.find((o) => o.value === f.faculty_id)?.label ?? 'Your mentor' });
      if (!offerFailed) toast.success(internship ? 'Internship details updated' : 'Internship registered');
      if (internship) onDone?.();
    } catch (x) { toast.error(friendlyError(x)); } finally { setBusy(false); }
  };

  if (result !== undefined && !internship) {
    return (
      <div className="stack">
        <Alert kind={result.assignment?.status === 'active' ? 'ok' : 'info'}>
          {result.assignment?.status === 'active'
            ? <><b>{result.mentor}</b> is now your mentor and can see everything you submit.</>
            : <><b>{result.mentor}</b> is saved as your mentor. They’ll see your updates as soon as the administrators link their mentor account — you can start your weekly updates right away.</>}
        </Alert>
        <Button onClick={() => onDone?.()}>Continue</Button>
      </div>
    );
  }

  const noFaculty = !!f.department && !faculty.isLoading && options.length === 0;
  return (
    <form onSubmit={save} className="stack" noValidate>
      <div className="form-grid">
        <TextField label="Full name" placeholder="e.g. Hardik Patil" value={f.full_name} onChange={set('full_name')} error={errs.full_name} autoComplete="name" required />
        <TextField label="Roll number" value={f.roll_number} onChange={set('roll_number')} error={errs.roll_number} hint="Saved exactly as typed, so leading zeros are kept." inputMode="text" required />
        <SelectField label="Branch" value={f.department} onChange={(e) => changeDepartment(e.target.value)} error={errs.department} required>
          <option value="">Select your branch…</option>
          {(depts.data ?? []).map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
        </SelectField>
        <Combobox label="Faculty mentor" options={options} value={f.faculty_id} onChange={(v) => { setF((s) => ({ ...s, faculty_id: v })); setErrs((x) => ({ ...x, faculty_id: '' })); }}
          disabled={!f.department} loading={!!f.department && faculty.isLoading} error={errs.faculty_id}
          placeholder="Search and select your mentor" disabledText="Select your branch first"
          emptyText={`No faculty are available for ${f.department} right now. Please contact the administrator.`}
          hint={!f.department ? 'Select your department first to view available mentors.' : faculty.error ? 'Could not load faculty — please retry.' : noFaculty ? undefined : `${options.filter((o) => !o.disabled).length} faculty in ${f.department}`} />
        <TextField label="Company name" placeholder="e.g. Infosys, TCS, a startup…" value={f.company_name} onChange={set('company_name')} error={errs.company_name} required />
        <TextField label="Internship domain" value={f.domain} onChange={set('domain')} error={errs.domain} placeholder="e.g. Machine Learning, Web Development" required />
        <TextField label="Internship start date" type="date" value={f.start_date} onChange={(e) => { const v = e.target.value; setF((s) => ({ ...s, start_date: v, end_date: s.end_date || (v ? isoDay(addMonths(new Date(v), 2)) : '') })); }} error={errs.start_date} required />
        <TextField label="Internship end date" type="date" value={f.end_date} min={f.start_date || undefined} onChange={set('end_date')} error={errs.end_date} required />
      </div>
      {noFaculty && <Alert kind="warn">No mentors are currently available in {f.department}. An administrator can add or enable faculty members.</Alert>}
      <OfferLetterField stored={storedOffer} staged={offerFile} onStage={setOfferFile} onChanged={() => void qc.invalidateQueries({ queryKey: ['files'] })} />
      <p className="muted small">Weekly updates are added month by month from the Weekly updates page — each month opens four weeks.</p>
      <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={busy}>{internship ? 'Save changes' : 'Register internship'}</Button>
      </div>
    </form>
  );
}
