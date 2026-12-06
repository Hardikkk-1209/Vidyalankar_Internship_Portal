import type { ReactNode } from 'react';
import { ArtEmpty, type ArtKind } from './Illustrations';

export function EmptyState({ kind = 'files', title, text, action }: { kind?: ArtKind; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <ArtEmpty kind={kind} />
      <h4>{title}</h4>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = (error as { message?: string })?.message ?? 'Something went wrong.';
  return (
    <div className="empty">
      <ArtEmpty kind="search" />
      <h4>We couldn’t load this</h4>
      <p>{msg}</p>
      {onRetry && <button className="btn btn-soft btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}
