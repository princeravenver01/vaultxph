import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Link2,
  Lock,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import './AchievementsView.css';

const BADGE_ICONS = {
  registered: Sparkles,
  profile: UserCheck,
  share: Link2,
  first_invite: Users,
  activate: Award,
  builder5: Trophy,
};

export default function AchievementsView({ onNavigateTab }) {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [data, setData] = useState({
    unlockedCount: 0,
    totalCount: 18,
    completionPct: 0,
    journeyPct: 0,
    journeySteps: [],
    series: [],
  });
  const [filterSeries, setFilterSeries] = useState('all');

  const loadAchievements = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/referrals/achievements?username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error('Failed to load achievements:', err);
    }
  }, [username]);

  useEffect(() => {
    loadAchievements();
  }, [loadAchievements]);

  const firstPendingIdx = data.journeySteps.findIndex((s) => !s.unlocked);
  const earnedBadgesCount = data.journeySteps.filter((s) => s.unlocked).length;
  const visibleSeries =
    filterSeries === 'all'
      ? data.series
      : data.series.filter((s) => s.id === filterSeries);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.max(4, data.completionPct) / 100) * circumference;

  return (
    <div className="vx-ach-page">
      {/* 1. Techy Hero with Radial Progress Ring */}
      <section className="vx-ach-hero" aria-label="Achievements Overview">
        <div className="vx-ach-hero-left">
          <div className="vx-active-eyebrow">
            <Trophy size={13} /> VaultX Achievements
          </div>
          <h1>
            Milestone <span style={{ color: 'var(--vx-gold)' }}>Command</span>
          </h1>
          <p>
            Track your VaultX onboarding journey, earned badges, and network milestones in real
            time.
          </p>

          <div className="vx-ach-stat-pills">
            <span className="vx-ach-stat-pill">
              Journey: <strong>{data.journeyPct}%</strong>
            </span>
            <span className="vx-ach-stat-pill">
              Badges: <strong>{earnedBadgesCount}/{data.journeySteps.length || 6}</strong>
            </span>
            <span className="vx-ach-stat-pill">
              Completion: <strong>{data.completionPct}%</strong>
            </span>
          </div>
        </div>

        <div className="vx-ring-wrap" aria-label={`${data.unlockedCount} of ${data.totalCount} unlocked`}>
          <svg className="vx-ring-svg" viewBox="0 0 112 112">
            <defs>
              <linearGradient id="vxRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#E2C185" />
                <stop offset="100%" stopColor="#34D399" />
              </linearGradient>
            </defs>
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="8"
            />
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="url(#vxRingGrad)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{ transition: 'stroke-dashoffset 0.5s ease' }}
            />
          </svg>
          <div className="vx-ring-center">
            <strong>
              {data.unlockedCount}/{data.totalCount}
            </strong>
            <span>Unlocked</span>
          </div>
        </div>
      </section>

      {/* 2. Split Journey Stepper + Badge Vault */}
      <section className="vx-ach-split">
        <article className="vx-journey-card" aria-label="Your VaultX Journey">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="vx-active-eyebrow">
              <Sparkles size={13} /> Your VaultX Journey
            </div>
            <strong style={{ color: 'var(--vx-gold)', fontSize: '0.86rem' }}>
              {data.journeyPct}% Complete
            </strong>
          </div>

          <div className="vx-stepper">
            {data.journeySteps.map((step, idx) => {
              const isNext = idx === firstPendingIdx;
              const isLocked = !step.unlocked && !isNext;
              return (
                <div
                  key={step.id}
                  className={`vx-step-item ${
                    step.unlocked ? 'is-done' : isNext ? 'is-next' : 'is-locked'
                  }`}
                >
                  <div className="vx-journey-left">
                    <span
                      className={`vx-step-circle ${
                        step.unlocked ? 'is-done' : isNext ? 'is-next' : ''
                      }`}
                    >
                      {step.unlocked ? (
                        <CheckCircle2 size={16} />
                      ) : isLocked ? (
                        <Lock size={13} />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 6,
                          fontSize: '0.82rem',
                          fontWeight: 700,
                        }}
                      >
                        <span
                          style={{
                            color: step.unlocked ? 'var(--vx-success)' : 'var(--vx-text-primary)',
                          }}
                        >
                          {step.title}
                        </span>
                        {step.unlocked && <span className="vx-feed-badge">✓ {step.badge}</span>}
                        {isNext && (
                          <span
                            className="vx-feed-badge"
                            style={{
                              background: 'rgba(226, 193, 133, 0.16)',
                              color: 'var(--vx-gold)',
                            }}
                          >
                            Next
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                        {step.desc}
                      </div>
                    </div>
                  </div>

                  {isNext && step.actionTab && onNavigateTab && (
                    <button
                      type="button"
                      className="vx-btn-primary"
                      style={{
                        width: 'auto',
                        height: 32,
                        padding: '0 12px',
                        fontSize: '0.74rem',
                        flexShrink: 0,
                      }}
                      onClick={() => onNavigateTab(step.actionTab)}
                    >
                      {step.actionLabel} <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </article>

        {/* Badge Vault */}
        <article className="vx-vault-badges-card" aria-label="Journey Badges">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="vx-active-eyebrow">
              <Award size={13} /> Badge Vault
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
              {earnedBadgesCount} Earned
            </span>
          </div>

          <div className="vx-badges-grid">
            {data.journeySteps.map((step) => {
              const Icon = BADGE_ICONS[step.id] || Award;
              return (
                <div
                  key={`badge-${step.id}`}
                  className={`vx-badge-tile ${step.unlocked ? 'is-earned' : 'is-locked'}`}
                >
                  <span className="vx-ref-kpi-icon">
                    {step.unlocked ? <Icon size={16} /> : <Lock size={14} />}
                  </span>
                  <strong>{step.badge}</strong>
                  <span>{step.unlocked ? 'Earned' : 'Locked'}</span>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* 3. Organized Milestone Series */}
      <div className="vx-section-bar">
        <h2 className="vx-section-title">Milestone Series</h2>
        <div className="vx-cat-pills" role="tablist" aria-label="Filter Achievement Series">
          <button
            type="button"
            className={`vx-cat-pill ${filterSeries === 'all' ? 'is-active' : ''}`}
            onClick={() => setFilterSeries('all')}
          >
            All ({data.totalCount})
          </button>
          {data.series.map((s) => {
            const done = s.items.filter((i) => i.unlocked).length;
            return (
              <button
                key={s.id}
                type="button"
                className={`vx-cat-pill ${filterSeries === s.id ? 'is-active' : ''}`}
                onClick={() => setFilterSeries(s.id)}
              >
                {s.label} ({done}/{s.items.length})
              </button>
            );
          })}
        </div>
      </div>

      {visibleSeries.map((group) => (
        <section key={group.id} className="vx-series-panel" aria-label={group.label}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="vx-active-eyebrow">{group.label}</div>
            <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
              {group.items.filter((i) => i.unlocked).length} / {group.items.length} Unlocked
            </span>
          </div>
          <div className="vx-series-grid">
            {group.items.map((item) => (
              <article
                key={item.id}
                className={`vx-milestone-card ${item.unlocked ? 'is-unlocked' : 'is-locked'}`}
              >
                <span className="vx-ref-kpi-icon" style={{ flexShrink: 0 }}>
                  {item.unlocked ? (
                    <CheckCircle2 size={15} color="var(--vx-success)" />
                  ) : (
                    <Lock size={14} color="var(--vx-text-muted)" />
                  )}
                </span>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{item.title}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)', marginTop: 2 }}>
                    {item.desc}
                  </div>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      marginTop: 5,
                      color: item.unlocked ? 'var(--vx-success)' : 'var(--vx-text-muted)',
                    }}
                  >
                    {item.unlocked ? 'Unlocked' : 'Locked'}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
