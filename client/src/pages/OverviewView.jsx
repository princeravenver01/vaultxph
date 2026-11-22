import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Copy,
  Globe,
  Layers,
  Link2,
  Lock,
  Sparkles,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import './OverviewView.css';

function timeAgo(iso) {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function OverviewView({ onNavigateTab }) {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';
  const firstName = currentUser?.firstName || username;

  const [range, setRange] = useState('7D');
  const [portfolio, setPortfolio] = useState({
    legacyBalanceUsd: 0,
    tradingRewardsUsd: 0,
    networkBonusUsd: 0,
    totalEarnedUsd: 0,
    verifiedAvailableUsd: 0,
    packages: [],
  });
  const [network, setNetwork] = useState({
    teamSize: 0,
    directInvites: 0,
    totalBonusUsd: 0,
    levels: [],
  });
  const [leadership, setLeadership] = useState({
    gsvUsd: 0,
    currentRankName: 'Bronze Leader (In Progress)',
    progressPct: 0,
    nextRank: { name: 'Bronze Leader', gsvTarget: 10000 },
  });
  const [achievements, setAchievements] = useState({
    unlockedCount: 0,
    totalCount: 18,
    completionPct: 0,
  });
  const [ecosystem, setEcosystem] = useState({
    metrics: { totalMembers: 0, activePackagesCount: 0, totalVolumeUsd: 0, totalRewardsUsd: 0 },
    topEarners: [],
    topRanks: [],
    recentRegistrations: [],
  });
  const [copiedRef, setCopiedRef] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, nRes, lRes, aRes, eRes] = await Promise.all([
        fetch(`/api/packages/portfolio?username=${encodeURIComponent(username)}`),
        fetch(`/api/referrals/network?username=${encodeURIComponent(username)}`),
        fetch(`/api/referrals/leadership?username=${encodeURIComponent(username)}`),
        fetch(`/api/referrals/achievements?username=${encodeURIComponent(username)}`),
        fetch('/api/referrals/ecosystem'),
      ]);
      if (pRes.ok) setPortfolio(await pRes.json());
      if (nRes.ok) setNetwork(await nRes.json());
      if (lRes.ok) setLeadership(await lRes.json());
      if (aRes.ok) setAchievements(await aRes.json());
      if (eRes.ok) setEcosystem(await eRes.json());
    } catch (err) {
      console.error('Overview load error:', err);
    }
  }, [username]);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 10000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const referralUrl = `${window.location.origin}/?ref=${
    network.referralCode || currentUser?.referralCode || 'VAULTX'
  }`;

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(referralUrl);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  // Build trajectory points from live totalEarnedUsd & active package daily rates
  const chartPoints = useMemo(() => {
    const count = range === '7D' ? 7 : 14;
    const total = Math.max(0, Number(portfolio.totalEarnedUsd || 0));
    const dailyEst = portfolio.packages
      .filter((p) => p.status === 'active')
      .reduce((s, p) => s + (Number(p.amountUsd) * Number(p.currentRate)) / 100, 0);

    const pts = [];
    for (let i = 0; i < count; i++) {
      const ratio = i / Math.max(1, count - 1);
      const val = total > 0 ? total * Math.pow(ratio, 0.85) : dailyEst * i;
      pts.push(Number(val.toFixed(2)));
    }
    return pts;
  }, [portfolio, range]);

  const { linePath, areaPath, maxY } = useMemo(() => {
    const max = Math.max(10, ...chartPoints);
    const w = 480;
    const h = 155;
    const coords = chartPoints.map((v, idx) => {
      const x = (idx / Math.max(1, chartPoints.length - 1)) * w;
      const y = h - (v / max) * (h - 24) - 10;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M${coords.join(' L')}`;
    const area = `${line} L${w},${h} L0,${h} Z`;
    return { linePath: line, areaPath: area, maxY: max };
  }, [chartPoints]);

  // Donut segments for Principal vs Trading Rewards vs Network Bonus
  const totalMix = Math.max(
    1,
    portfolio.legacyBalanceUsd + portfolio.tradingRewardsUsd + portfolio.networkBonusUsd
  );
  const segPrincipal = (portfolio.legacyBalanceUsd / totalMix) * 100;
  const segTrading = (portfolio.tradingRewardsUsd / totalMix) * 100;
  const segBonus = (portfolio.networkBonusUsd / totalMix) * 100;

  const r = 50;
  const circ = 2 * Math.PI * r;
  const len1 = (segPrincipal / 100) * circ;
  const len2 = (segTrading / 100) * circ;
  const len3 = (segBonus / 100) * circ;

  return (
    <div className="vx-ov-page">
      {/* 1. Executive Welcome Strip */}
      <section className="vx-ov-hero">
        <div>
          <div className="vx-active-eyebrow">
            <Sparkles size={13} /> VaultX Command Overview
          </div>
          <h1>
            Welcome back, <span>{firstName}</span>
          </h1>
          <p>
            Rank: <strong style={{ color: 'var(--vx-text-primary)' }}>{leadership.currentRankName}</strong>{' '}
            • Achievements:{' '}
            <strong style={{ color: 'var(--vx-gold)' }}>
              {achievements.unlockedCount}/{achievements.totalCount}
            </strong>
          </p>
        </div>

        <div className="vx-ov-actions">
          <button
            type="button"
            className="vx-btn-ghost"
            style={{ height: 38, fontSize: '0.8rem' }}
            onClick={() => onNavigateTab('withdrawals')}
          >
            Withdraw (${portfolio.verifiedAvailableUsd.toFixed(2)})
          </button>
          <button
            type="button"
            className="vx-btn-primary"
            style={{ width: 'auto', height: 38, padding: '0 16px', fontSize: '0.8rem' }}
            onClick={() => onNavigateTab('packages')}
          >
            Activate Package <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {/* 2. 4 Live KPI Cards */}
      <section className="vx-ov-kpis" aria-label="Key Metrics">
        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-top">
            <span className="vx-ref-kpi-icon">
              <Lock size={15} />
            </span>
            <span className="vx-vault-tag is-locked">Principal</span>
          </div>
          <div className="vx-ov-kpi-val">
            ${portfolio.legacyBalanceUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="vx-ov-kpi-sub">Legacy Balance Record</div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-top">
            <span className="vx-ref-kpi-icon" style={{ color: 'var(--vx-success)' }}>
              <Wallet size={15} />
            </span>
            <span className="vx-vault-tag is-ready">Withdrawable</span>
          </div>
          <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-gold)' }}>
            ${portfolio.verifiedAvailableUsd.toFixed(2)}
          </div>
          <div className="vx-ov-kpi-sub">Verified Available Earnings</div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-top">
            <span className="vx-ref-kpi-icon">
              <TrendingUp size={15} />
            </span>
            <span className="vx-vault-tag is-gold">Trading + Ref</span>
          </div>
          <div className="vx-ov-kpi-val">${portfolio.totalEarnedUsd.toFixed(2)}</div>
          <div className="vx-ov-kpi-sub">Total Earned (All Sources)</div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-top">
            <span className="vx-ref-kpi-icon" style={{ color: 'var(--vx-blue)' }}>
              <Users size={15} />
            </span>
            <span className="vx-feed-badge">L1–L4</span>
          </div>
          <div className="vx-ov-kpi-val">{network.teamSize}</div>
          <div className="vx-ov-kpi-sub">
            Team Size • ${Number(leadership.gsvUsd).toLocaleString()} GSV
          </div>
        </article>
      </section>

      {/* 3. Visual Charts Row */}
      <section className="vx-ov-charts" aria-label="Analytics Charts">
        {/* Earnings Trajectory Chart */}
        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <div>
              <h2>Earnings Trajectory</h2>
              <span style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                Cumulative Trading &amp; Referral Credits
              </span>
            </div>

            <div className="vx-cat-pills">
              {['7D', '30D'].map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={`vx-cat-pill ${range === tf ? 'is-active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                  onClick={() => setRange(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          <div className="vx-ov-svg-box">
            <svg viewBox="0 0 480 155" className="vx-ov-svg" preserveAspectRatio="none">
              <defs>
                <linearGradient id="vxOvArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E2C185" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#E2C185" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="38" x2="480" y2="38" stroke="rgba(255,255,255,0.05)" />
              <line x1="0" y1="95" x2="480" y2="95" stroke="rgba(255,255,255,0.05)" />
              <path d={areaPath} fill="url(#vxOvArea)" />
              <path d={linePath} fill="none" stroke="#E2C185" strokeWidth="2.5" />
            </svg>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.7rem',
                color: 'var(--vx-text-muted)',
                marginTop: 4,
              }}
            >
              <span>Start ($0.00)</span>
              <span>Peak Scale: ${maxY.toFixed(2)}</span>
            </div>
          </div>
        </article>

        {/* Capital & Yield Mix + Activation Spotlight */}
        <div className="vx-ov-spotlight-stack">
          <article className="vx-ov-panel">
            <div className="vx-ov-panel-head">
              <h2>Total Profit &amp; Vault Mix</h2>
              <span style={{ fontSize: '0.73rem', color: 'var(--vx-success)' }}>
                ${portfolio.totalEarnedUsd.toFixed(2)}
              </span>
            </div>

            <div className="vx-ov-donut-wrap">
              <svg viewBox="0 0 132 132" className="vx-ov-donut-svg">
                <circle
                  cx="66"
                  cy="66"
                  r={r}
                  fill="none"
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth="14"
                />
                {len1 > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={r}
                    fill="none"
                    stroke="#E2C185"
                    strokeWidth="14"
                    strokeDasharray={`${len1} ${circ}`}
                  />
                )}
                {len2 > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={r}
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="14"
                    strokeDasharray={`${len2} ${circ}`}
                    strokeDashoffset={-len1}
                  />
                )}
                {len3 > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={r}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="14"
                    strokeDasharray={`${len3} ${circ}`}
                    strokeDashoffset={-(len1 + len2)}
                  />
                )}
              </svg>

              <div className="vx-ov-legend">
                <div className="vx-ov-legend-row">
                  <span className="vx-ov-legend-left">
                    <span className="vx-org-dot" style={{ background: '#E2C185' }} /> Principal
                  </span>
                  <strong>${portfolio.legacyBalanceUsd.toLocaleString()}</strong>
                </div>
                <div className="vx-ov-legend-row">
                  <span className="vx-ov-legend-left">
                    <span className="vx-org-dot" style={{ background: '#34D399' }} /> Trading Rewards
                  </span>
                  <strong>${portfolio.tradingRewardsUsd.toFixed(2)}</strong>
                </div>
                <div className="vx-ov-legend-row">
                  <span className="vx-ov-legend-left">
                    <span className="vx-org-dot" style={{ background: '#38BDF8' }} /> Network Bonus
                  </span>
                  <strong>${portfolio.networkBonusUsd.toFixed(2)}</strong>
                </div>
              </div>
            </div>
          </article>

          {/* Obsidian & Gold Spotlight Activation Card */}
          <article className="vx-ov-emerald-cta">
            <span
              className="vx-feed-badge"
              style={{
                alignSelf: 'flex-start',
                background: 'rgba(226, 193, 133, 0.14)',
                color: 'var(--vx-gold)',
              }}
            >
              <Zap size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} /> VaultX Starter
              Plan
            </span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <strong style={{ fontSize: '2rem', fontWeight: 800, color: '#ffffff' }}>$50</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--vx-gold)' }}>
                Starting Tier • Up to 2.00% Daily
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--vx-text-muted)', lineHeight: 1.45 }}>
              Activate multiple packages in one account and unlock 300% maximum earning potential.
            </p>
            <button
              type="button"
              className="vx-btn-primary"
              style={{ height: 38 }}
              onClick={() => onNavigateTab('packages')}
            >
              Get Started
            </button>
          </article>
        </div>
      </section>

      {/* Quick Referral Link Strip */}
      <section className="vx-ov-panel" aria-label="Quick Referral Link">
        <div className="vx-ov-panel-head">
          <div className="vx-active-eyebrow">
            <Link2 size={13} /> Your Referral Link
          </div>
          <button
            type="button"
            className="vx-link-gold"
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.76rem' }}
            onClick={() => onNavigateTab('referrals')}
          >
            Open Referral Network →
          </button>
        </div>
        <div className="vx-ref-link-row">
          <div className="vx-ref-url-box">{referralUrl}</div>
          <button
            type="button"
            className="vx-btn-primary"
            style={{ width: 'auto', height: 40, padding: '0 16px', flexShrink: 0 }}
            onClick={handleCopyRef}
          >
            {copiedRef ? <CheckCircle2 size={14} /> : <Copy size={14} />}
            {copiedRef ? 'Copied!' : 'Copy Link'}
          </button>
        </div>
      </section>

      {/* VAULTX Ecosystem Metrics */}
      <section className="vx-ov-panel" aria-label="VaultX Ecosystem Metrics">
        <div className="vx-ov-panel-head">
          <div className="vx-active-eyebrow">
            <Globe size={13} /> VAULTX Ecosystem Metrics
          </div>
          <span className="vx-network-pill" style={{ color: 'var(--vx-success)' }}>
            <span className="vx-pulse-dot" /> Live Network
          </span>
        </div>

        <div className="vx-ov-eco-grid">
          <div className="vx-ov-eco-tile">
            <small>Total Members</small>
            <strong>{ecosystem.metrics.totalMembers.toLocaleString()}</strong>
          </div>
          <div className="vx-ov-eco-tile">
            <small>Active Packages</small>
            <strong style={{ color: 'var(--vx-blue)' }}>
              {ecosystem.metrics.activePackagesCount.toLocaleString()}
            </strong>
          </div>
          <div className="vx-ov-eco-tile">
            <small>Ecosystem Volume</small>
            <strong style={{ color: 'var(--vx-gold)' }}>
              ${ecosystem.metrics.totalVolumeUsd.toLocaleString()}
            </strong>
          </div>
          <div className="vx-ov-eco-tile">
            <small>Total Rewards Credited</small>
            <strong style={{ color: 'var(--vx-success)' }}>
              ${ecosystem.metrics.totalRewardsUsd.toFixed(2)}
            </strong>
          </div>
        </div>
      </section>

      {/* Top Earners, Top Ranks & Real-Time Recent Registrations */}
      <section className="vx-ov-tri-grid" aria-label="Leaderboards and Recent Registrations">
        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Trophy size={15} color="var(--vx-gold)" /> Top Earners
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ecosystem.topEarners.map((u, idx) => (
              <div key={u.username} className="vx-ov-rank-row">
                <span>
                  <strong style={{ color: 'var(--vx-gold)', marginRight: 6 }}>#{idx + 1}</strong>@
                  {u.username}
                </span>
                <strong style={{ color: 'var(--vx-success)' }}>${u.earnedUsd.toFixed(2)}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Award size={15} color="var(--vx-gold)" /> Top Ranks
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ecosystem.topRanks.map((u, idx) => (
              <div key={u.username} className="vx-ov-rank-row">
                <div>
                  <strong style={{ color: 'var(--vx-gold)', marginRight: 6 }}>#{idx + 1}</strong>@
                  {u.username}
                  <div style={{ fontSize: '0.68rem', color: 'var(--vx-text-muted)' }}>
                    {u.rankName}
                  </div>
                </div>
                <strong>${u.gsvUsd.toLocaleString()} GSV</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <UserPlus size={15} color="var(--vx-blue)" /> Recent Registrations
            </h2>
            <span className="vx-network-pill" style={{ color: 'var(--vx-success)' }}>
              <span className="vx-pulse-dot" /> Live
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ecosystem.recentRegistrations.map((u) => (
              <div key={u.username} className="vx-ov-rank-row">
                <div>
                  <strong>@{u.username}</strong>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      color: 'var(--vx-text-muted)',
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    {u.referralCode}
                  </div>
                </div>
                <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                  {timeAgo(u.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* 4. Bottom Operational Bento */}
      <section className="vx-ov-bottom">
        {/* Active Packages Snapshot */}
        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Layers size={15} color="var(--vx-gold)" /> Active Packages (
              {portfolio.packages.length})
            </h2>
            <button
              type="button"
              className="vx-link-gold"
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.78rem' }}
              onClick={() => onNavigateTab('packages')}
            >
              Manage All →
            </button>
          </div>

          {portfolio.packages.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--vx-text-muted)' }}>
              No packages activated yet. Click <strong>Activate Package</strong> above to start
              earning daily rewards.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {portfolio.packages.slice(0, 4).map((pkg) => (
                <div key={pkg.uid} className="vx-ov-pkg-row">
                  <div>
                    <strong>{pkg.packageName}</strong>{' '}
                    <span style={{ color: 'var(--vx-text-muted)', fontSize: '0.72rem' }}>
                      ({pkg.uid})
                    </span>
                  </div>
                  <span style={{ color: 'var(--vx-gold)', fontWeight: 700 }}>
                    ${Number(pkg.amountUsd).toLocaleString()} • {Number(pkg.currentRate).toFixed(2)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Leadership & Achievements Momentum */}
        <article className="vx-ov-panel">
          <div className="vx-ov-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Award size={15} color="var(--vx-gold)" /> Rank &amp; Milestone Momentum
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div className="vx-stat-line" style={{ marginBottom: 5 }}>
                <span>Next Rank: {leadership.nextRank.name}</span>
                <strong style={{ color: 'var(--vx-gold)' }}>{leadership.progressPct}%</strong>
              </div>
              <div className="vx-level-bar-track">
                <div
                  className="vx-level-bar-fill"
                  style={{ width: `${Math.max(4, leadership.progressPct)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="vx-stat-line" style={{ marginBottom: 5 }}>
                <span>
                  <Trophy size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Achievements ({achievements.unlockedCount}/{achievements.totalCount})
                </span>
                <strong style={{ color: 'var(--vx-success)' }}>
                  {achievements.completionPct}%
                </strong>
              </div>
              <div className="vx-level-bar-track">
                <div
                  className="vx-level-bar-fill"
                  style={{
                    width: `${Math.max(4, achievements.completionPct)}%`,
                    background: 'linear-gradient(90deg, #10b981, #34d399)',
                  }}
                />
              </div>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}

