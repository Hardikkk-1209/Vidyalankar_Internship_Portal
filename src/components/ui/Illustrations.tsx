/* Original, theme-aware illustrations built from simple shapes (colours come from CSS tokens). */
/** The official Vidyalankar Institute of Technology logo. `size` is the height in px. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return <img className="logo-img" src="/vit-logo.jpg" alt="Vidyalankar Institute of Technology" height={size} style={{ height: size, width: 'auto' }} />;
}

const Leaf = ({ x, y, r, s = 1, c = 'var(--tint-mint-ink)' }: { x: number; y: number; r: number; s?: number; c?: string }) => (
  <ellipse cx={x} cy={y} rx={9 * s} ry={22 * s} fill={c} opacity=".85" transform={`rotate(${r} ${x} ${y})`} />
);

export function ArtHero({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 320 230" fill="none" aria-hidden>
      <circle cx="196" cy="108" r="88" fill="var(--panel)" opacity=".5" />
      <circle cx="48" cy="46" r="7" fill="var(--accent)" /><circle cx="290" cy="30" r="5" fill="var(--brand)" opacity=".6" />
      <path d="M262 150h18M271 141v18" stroke="var(--brand)" strokeWidth="3" strokeLinecap="round" opacity=".5" />
      <rect x="32" y="84" width="22" height="22" rx="6" stroke="var(--brand)" strokeWidth="3" opacity=".5" /><path d="m38 95 4 4 7-8" stroke="var(--brand)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".5" />
      {/* books */}
      <rect x="112" y="186" width="176" height="26" rx="8" fill="var(--brand)" />
      <rect x="126" y="162" width="148" height="26" rx="8" fill="var(--accent)" />
      <rect x="140" y="140" width="118" height="24" rx="8" fill="var(--tint-peach)" stroke="var(--tint-peach-ink)" strokeWidth="2" />
      <rect x="152" y="196" width="60" height="5" rx="2.5" fill="var(--brand-ink)" opacity=".5" />
      {/* person */}
      <path d="M176 140c0-26 14-44 34-44s34 18 34 44z" fill="var(--tint-sky)" stroke="var(--tint-sky-ink)" strokeWidth="2" />
      <rect x="190" y="104" width="64" height="40" rx="6" transform="rotate(-8 190 104)" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" />
      <circle cx="226" cy="124" r="5" fill="var(--accent)" transform="rotate(-8 190 104)" />
      <circle cx="204" cy="76" r="17" fill="var(--tint-butter)" stroke="var(--tint-butter-ink)" strokeWidth="2" />
      <path d="M187 74c2-17 28-24 34-4-12-2-24 0-34 4z" fill="var(--brand)" />
      <path d="M191 148c-12 6-22 18-30 36" stroke="var(--tint-sky-ink)" strokeWidth="9" strokeLinecap="round" />
      {/* plant */}
      <rect x="62" y="172" width="34" height="40" rx="9" fill="var(--tint-rose)" stroke="var(--tint-rose-ink)" strokeWidth="2" />
      <Leaf x={79} y={146} r={-24} s={1.1} /><Leaf x={92} y={150} r={22} c="var(--ok)" /><Leaf x={68} y={152} r={-48} s={.9} c="var(--ok)" /><Leaf x={80} y={134} r={2} s={.9} />
    </svg>
  );
}

export function ArtAuth({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 360 260" fill="none" aria-hidden>
      <circle cx="180" cy="132" r="110" fill="var(--panel)" opacity=".45" />
      <rect x="86" y="62" width="188" height="132" rx="18" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" />
      <rect x="104" y="82" width="70" height="10" rx="5" fill="var(--brand)" /><rect x="104" y="102" width="116" height="7" rx="3.5" fill="var(--line-strong)" /><rect x="104" y="116" width="96" height="7" rx="3.5" fill="var(--line-strong)" />
      <rect x="104" y="140" width="44" height="30" rx="9" fill="var(--tint-peach)" /><rect x="154" y="140" width="44" height="30" rx="9" fill="var(--tint-mint)" /><rect x="204" y="140" width="52" height="30" rx="9" fill="var(--tint-sky)" />
      <circle cx="262" cy="64" r="26" fill="var(--accent)" /><path d="m250 64 9 9 16-18" stroke="var(--accent-ink)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="66" cy="176" r="9" fill="var(--brand)" opacity=".7" /><circle cx="300" cy="196" r="6" fill="var(--accent)" />
      <path d="M52 100h16M60 92v16" stroke="var(--brand)" strokeWidth="3" strokeLinecap="round" opacity=".5" />
      <rect x="250" y="206" width="60" height="30" rx="15" fill="var(--brand)" /><circle cx="268" cy="221" r="6" fill="var(--brand-ink)" />
    </svg>
  );
}

export type ArtKind = 'files' | 'reviews' | 'people' | 'search' | 'calendar' | 'inbox';
export function ArtEmpty({ kind = 'files', className = 'art' }: { kind?: ArtKind; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 124" fill="none" aria-hidden>
      <ellipse cx="80" cy="104" rx="56" ry="9" fill="var(--panel-3)" />
      <circle cx="80" cy="56" r="44" fill="var(--brand-soft)" />
      {kind === 'files' && (<><rect x="52" y="30" width="46" height="58" rx="9" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" transform="rotate(-8 75 59)" /><rect x="62" y="26" width="46" height="58" rx="9" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" /><rect x="70" y="40" width="30" height="5" rx="2.5" fill="var(--accent)" /><rect x="70" y="52" width="26" height="4" rx="2" fill="var(--line-strong)" /><rect x="70" y="62" width="20" height="4" rx="2" fill="var(--line-strong)" /></>)}
      {kind === 'reviews' && (<><rect x="46" y="32" width="68" height="46" rx="14" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" /><path d="M64 78l-4 14 18-14" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" /><rect x="58" y="46" width="44" height="5" rx="2.5" fill="var(--accent)" /><rect x="58" y="58" width="30" height="4" rx="2" fill="var(--line-strong)" /></>)}
      {kind === 'people' && (<><circle cx="66" cy="48" r="12" fill="var(--tint-peach)" stroke="var(--tint-peach-ink)" strokeWidth="2.5" /><circle cx="98" cy="52" r="10" fill="var(--tint-sky)" stroke="var(--tint-sky-ink)" strokeWidth="2.5" /><path d="M44 86c0-14 10-22 22-22s22 8 22 22zM84 86c0-11 6-18 14-18s16 7 16 18z" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" /></>)}
      {kind === 'search' && (<><circle cx="76" cy="52" r="20" fill="var(--panel)" stroke="var(--brand)" strokeWidth="4" /><path d="m91 67 16 16" stroke="var(--accent)" strokeWidth="6" strokeLinecap="round" /><path d="M68 52h16" stroke="var(--line-strong)" strokeWidth="4" strokeLinecap="round" /></>)}
      {kind === 'calendar' && (<><rect x="48" y="32" width="64" height="56" rx="12" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" /><rect x="48" y="32" width="64" height="16" rx="10" fill="var(--brand)" /><circle cx="68" cy="64" r="4" fill="var(--accent)" /><circle cx="82" cy="64" r="4" fill="var(--line-strong)" /><circle cx="96" cy="64" r="4" fill="var(--line-strong)" /><circle cx="68" cy="76" r="4" fill="var(--line-strong)" /></>)}
      {kind === 'inbox' && (<><path d="M46 62l12-24h44l12 24v22a8 8 0 0 1-8 8H54a8 8 0 0 1-8-8z" fill="var(--panel)" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" /><path d="M46 62h24l4 8h12l4-8h24" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" /><circle cx="108" cy="36" r="7" fill="var(--accent)" /></>)}
      <circle cx="28" cy="34" r="4" fill="var(--accent)" /><circle cx="134" cy="84" r="3" fill="var(--brand)" opacity=".6" /><path d="M126 26h10M131 21v10" stroke="var(--brand)" strokeWidth="2.5" strokeLinecap="round" opacity=".5" />
    </svg>
  );
}
