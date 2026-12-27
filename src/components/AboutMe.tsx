'use client';

import { Building2, CalendarDays, MapPin } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { profileName, totalDownloads } from '@/lib/derived';
import { formatCount } from '@/lib/format';
import { homeUrl } from '@/lib/nav';
import { useRouter } from '@/lib/router';
import type { AppEntry, OwnerProfile } from '@/lib/types';
import { Socials } from './Socials';
import { Panel } from './ui';
import { ViewableImage } from './ImageViewer';

const LANG_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#06b6d4'];

/** Counts up from 0 to `target` once (skipped for reduced motion). */
function useCountUp(target: number | null, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (target === null) return;
    if (target === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return target === null ? null : v;
}

function Stat({ value, label, onClick, href }: { value: number | null; label: string; onClick?: () => void; href?: string }) {
  const n = useCountUp(value);
  const inner = (
    <>
      <b>{n === null ? '–' : formatCount(n)}</b>
      <span>{label}</span>
    </>
  );
  return href ? (
    <a className="about-stat" href={href} target="_blank" rel="noopener noreferrer">{inner}</a>
  ) : (
    <button className="about-stat" onClick={onClick}>{inner}</button>
  );
}

/** Full-width About me card: identity on top, stat row, then links. */
export function AboutMe({ profile: u, apps }: { profile: OwnerProfile; apps: AppEntry[] | null }) {
  const router = useRouter();
  const downloads = apps ? apps.reduce((s, a) => s + totalDownloads(a), 0) : null;
  const since = u.createdAt?.getFullYear();
  // Prefer the synced profile's top_languages (with GitHub colours); fall back to apps' primary languages.
  const langs: { name: string; color?: string; percent: number }[] = useMemo(() => {
    if (u.topLanguages.length > 0) return u.topLanguages.slice(0, 6);
    const m = new Map<string, number>();
    apps?.forEach((x) => x.language && m.set(x.language, (m.get(x.language) ?? 0) + 1));
    const total = [...m.values()].reduce((x, y) => x + y, 0);
    return [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 6).map(([name, c]) => ({ name, percent: (c * 100) / total }));
  }, [u.topLanguages, apps]);
  return (
    <Panel>
      <h2 className="about-title" style={{ marginBottom: 16 }}>About me</h2>
      <div className="portfolio-head">
        {u.avatarUrl && (
          <ViewableImage className="avatar" src={u.avatarUrl} label={`${profileName(u)}'s photo`} width={76} height={76} />
        )}
        <div style={{ flex: 1, minWidth: 220, maxWidth: 560 }}>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{profileName(u)}</div>
          <div className="muted" style={{ fontSize: 13 }}>@{u.login}</div>
          {u.bio && <p style={{ marginTop: 8, fontSize: 13.5, lineHeight: 1.5 }}>{u.bio}</p>}
          <div className="chips">
            {u.location && <span><MapPin size={15} />{u.location}</span>}
            {u.company && <span><Building2 size={15} />{u.company}</span>}
            {since && <span><CalendarDays size={15} />On GitHub since {since}</span>}
          </div>
        </div>
      </div>
      <div className="portfolio-stats">
        <Stat value={apps ? apps.length : null} label="Apps" onClick={() => router.push(homeUrl({ platform: 'all' }))} />
        <Stat value={downloads} label="Downloads" onClick={() => router.push(homeUrl({ platform: 'all', sort: 'downloads' }))} />
        <Stat value={u.followers} label="Followers" href={`${u.htmlUrl}?tab=followers`} />
        <Stat value={u.publicRepos} label="Repos" href={`${u.htmlUrl}?tab=repositories`} />
      </div>
      {langs.length > 0 && (
        <div className="langs">
          <div className="about-label">Top languages</div>
          <div className="lang-bar" role="img" aria-label={langs.map((l) => `${l.name} ${Math.round(l.percent)}%`).join(', ')}>
            {langs.map((l, i) => (
              <span key={l.name} style={{ flex: l.percent, background: l.color ?? LANG_COLORS[i % LANG_COLORS.length] }} title={`${l.name} ${l.percent.toFixed(1)}%`} />
            ))}
          </div>
          <div className="lang-list">
            {langs.map((l, i) => (
              <button key={l.name} className="lang" onClick={() => router.push(homeUrl({ platform: 'all', q: l.name }))}>
                <i style={{ background: l.color ?? LANG_COLORS[i % LANG_COLORS.length] }} />
                {l.name}
                <span>{l.percent < 1 ? '<1' : Math.round(l.percent)}%</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <Socials profile={u} align="start" withGithub />
    </Panel>
  );
}
