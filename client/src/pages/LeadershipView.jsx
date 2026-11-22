import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Crown,
  Gift,
  Lock,
  Medal,
  Shield,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import './LeadershipView.css';

const RANK_ICONS = {
  bronze: Medal,
  silver: Star,
  gold: Crown,
  platinum: Award,
  diamond: Trophy,
  crown: Shield,
};

export default function LeadershipView() {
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
    gsvUsd: 0,
    currentRankName: 'Bronze Leader (In Progress)',
    achievedRankId: null,
    nextRank: { id: 'bronze', name: 'Bronze Leader', gsvTarget: 10000, monthlyRewardUsd: 250 },
    progressPct: 0,
    remainingGsv: 10000,
    projectedMonthlyUsd: 0,
    lifetimeLeadershipUsd: 0,
    ranks: [
      { id: 'bronze', name: 'Bronze Leader', gsvTarget: 10000, monthlyRewardUsd: 250 },
      { id: 'silver', name: 'Silver Leader', gsvTarget: 25000, monthlyRewardUsd: 750 },
      { id: 'gold', name: 'Gold Leader', gsvTarget: 50000, monthlyRewardUsd: 1800 },
      { id: 'platinum', name: 'Platinum Leader', gsvTarget: 100000, monthlyRewardUsd: 4000 },
      { id: 'diamond', name: 'Diamond Leader', gsvTarget: 250000, monthlyRewardUsd: 10000 },
      { id: 'crown', name: 'Crown Ambassador', gsvTarget: 500000, monthlyRewardUsd: 25000 },
    ],
    timeline: [{ date: 'Member', title: 'Joined VAULTX PH', active: true }],
  });

  const loadLeadership = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/referrals/leadership?username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error('Failed to load leadership journey:', err);
    }
  }, [username]);

  useEffect(() => {
    loadLeadership();
  }, [loadLeadership]);

  return (
    <div className="vx-lead-page">
      <div className="vx-lead-head">
        <h1>
          <span>Leadership</span> Journey
        </h1>
        <p>Track your Group Sales Volume (GSV) progress toward elite leadership ranks.</p>
      </div>

      {/* Hero Rank Progress Card */}
      <section className="vx-lead-hero" aria-label="Current Leadership Progress">
        <div>
          <div className="vx-rank-badge-row">
            <span className="vx-rank-emblem">
              <Medal size={22} />
            </span>
            <div>
              <div className="vx-active-eyebrow">Current Rank</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--vx-gold)' }}>
                {data.currentRankName}
              </div>
            </div>
          </div>

          <div style={{ fontSize: '0.78rem', color: 'var(--vx-text-muted)', marginBottom: 4 }}>
            Group Sales Volume (GSV)
          </div>
          <div className="vx-gsv-amount">
            ${Number(data.gsvUsd).toLocaleString()}{' '}
            <span>/ ${Number(data.nextRank.gsvTarget).toLocaleString()}</span>
          </div>

          <div className="vx-level-bar-track" style={{ height: 7, marginBottom: 8 }}>
            <div className="vx-level-bar-fill" style={{ width: `${Math.max(2, data.progressPct)}%` }} />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.74rem',
              color: 'var(--vx-text-muted)',
            }}
          >
            <span>{data.progressPct}% complete</span>
            <span>${Number(data.remainingGsv).toLocaleString()} remaining</span>
          </div>
        </div>

        <div className="vx-projected-box">
          <small>Projected Reward</small>
          <strong>${Number(data.projectedMonthlyUsd).toLocaleString()}</strong>
          <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>Monthly</span>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="vx-ref-kpi-grid" aria-label="Leadership Metrics">
        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-label">Lifetime Leadership Earnings</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-gold)' }}>
            ${Number(data.lifetimeLeadershipUsd).toLocaleString()}
          </div>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-label">Group Sales Volume</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-success)' }}>
            ${Number(data.gsvUsd).toLocaleString()}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>All-time GSV</span>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-label">Leadership Rewards</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-blue)' }}>
            ${Number(data.projectedMonthlyUsd).toLocaleString()}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>Total earned</span>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-label">Next Rank Progress</div>
          <div className="vx-ref-kpi-value" style={{ fontSize: '1.15rem', color: '#c084fc' }}>
            {data.nextRank.name}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
            {data.progressPct}% to next
          </span>
        </article>
      </section>

      {/* 6-Tier Rank Cards */}
      <section className="vx-ranks-grid" aria-label="Leadership Ranks">
        {data.ranks.map((rank) => {
          const Icon = RANK_ICONS[rank.id] || Medal;
          const achieved = data.gsvUsd >= rank.gsvTarget;
          const isTarget = !achieved && data.nextRank.id === rank.id;
          const isLocked = !achieved && !isTarget;
          const pct = achieved
            ? 100
            : isTarget
              ? Math.min(100, Math.round((data.gsvUsd / rank.gsvTarget) * 100))
              : 0;

          return (
            <article
              key={rank.id}
              aria-disabled={isLocked}
              className={`vx-rank-card ${isTarget ? 'is-target' : ''} ${
                achieved ? 'is-achieved' : ''
              } ${isLocked ? 'is-locked' : ''}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="vx-rank-card-icon">
                  <Icon size={16} />
                </span>
                {achieved && <span className="vx-feed-badge">Unlocked</span>}
                {isTarget && (
                  <span
                    className="vx-feed-badge"
                    style={{ background: 'rgba(226, 193, 133, 0.14)', color: 'var(--vx-gold)' }}
                  >
                    In Progress
                  </span>
                )}
                {isLocked && <Lock size={13} color="var(--vx-text-muted)" />}
              </div>

              <div>
                <div className="vx-rank-card-title">{rank.name}</div>
                <div className="vx-rank-card-gsv">
                  ${Number(rank.gsvTarget).toLocaleString()} GSV
                </div>
              </div>

              <div className="vx-level-bar-track" style={{ height: 4 }}>
                <div
                  className="vx-level-bar-fill"
                  style={{ width: `${isLocked ? 0 : Math.max(4, pct)}%` }}
                />
              </div>
            </article>
          );
        })}
      </section>

      {/* Bottom Bento: Timeline + Next Milestone */}
      <section className="vx-lead-bottom">
        <article className="vx-bento-panel">
          <div className="vx-active-eyebrow">
            <Sparkles size={13} /> Leadership Timeline
          </div>

          <div className="vx-timeline-list">
            {data.timeline.map((item, idx) => (
              <div key={idx} className="vx-timeline-item">
                <span className={`vx-timeline-dot ${item.active ? 'is-active' : ''}`} />
                <span className="vx-timeline-date">{item.date}</span>
                <span style={{ color: item.active ? 'var(--vx-text-primary)' : 'var(--vx-text-secondary)' }}>
                  {item.title}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="vx-bento-panel">
          <div className="vx-active-eyebrow" style={{ color: 'var(--vx-success)' }}>
            <TrendingUp size={13} /> Next Milestone
          </div>

          <div className="vx-rank-badge-row" style={{ marginBottom: 4 }}>
            <span className="vx-rank-emblem">
              <Gift size={20} />
            </span>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--vx-gold)' }}>
                {data.nextRank.name.toUpperCase()}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                ${Number(data.remainingGsv).toLocaleString()} GSV remaining
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(7, 11, 18, 0.55)',
              border: '1px solid var(--vx-border-subtle)',
              fontSize: '0.76rem',
              color: 'var(--vx-text-muted)',
              lineHeight: 1.45,
            }}
          >
            Unlock <strong style={{ color: 'var(--vx-gold)' }}>${Number(data.nextRank.monthlyRewardUsd).toLocaleString()}/mo</strong>{' '}
            in projected leadership rewards when your 4-level organization reaches{' '}
            <strong style={{ color: 'var(--vx-text-primary)' }}>
              ${Number(data.nextRank.gsvTarget).toLocaleString()}
            </strong>{' '}
            in active &amp; completed package volume.
          </div>
        </article>
      </section>
    </div>
  );
}

