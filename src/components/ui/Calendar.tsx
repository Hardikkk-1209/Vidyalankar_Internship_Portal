import { useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cx, isoDay } from '@/lib/utils';

export function Calendar({ marks, range }: { marks?: Set<string>; range?: { start: Date; end: Date } }) {
  const [cur, setCur] = useState(() => new Date());
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(cur), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(cur), { weekStartsOn: 1 }) });
  const now = new Date();
  return (
    <div className="cal">
      <div className="cal-head">
        <button className="cal-nav" onClick={() => setCur(addMonths(cur, -1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
        <b>{format(cur, 'MMMM yyyy')}</b>
        <button className="cal-nav" onClick={() => setCur(addMonths(cur, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
      </div>
      <div className="cal-grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {days.map((d) => (
          <div key={d.toISOString()} title={marks?.has(isoDay(d)) ? 'Weekly update due' : undefined}
            className={cx('cal-day', !isSameMonth(d, cur) && 'out', isSameDay(d, now) && 'today', marks?.has(isoDay(d)) && 'due', range && d >= range.start && d <= range.end && !isSameDay(d, now) && 'range')}>
            {format(d, 'd')}
          </div>
        ))}
      </div>
      {marks && <div className="legend"><span><i />Weekly update due</span></div>}
    </div>
  );
}
