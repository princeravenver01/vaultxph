import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Activity,
  Award,
  CheckCircle2,
  Copy,
  Layers,
  Link2,
  QrCode,
  Share2,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import './ReferralNetworkView.css';

function timeAgo(iso) {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ReferralNetworkView({ onNavigateWithdrawals }) {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [network, setNetwork] = useState({
    referralCode: currentUser?.referralCode || '',
    status: 'Active Member',
    directInvites: 0,
    teamSize: 0,
    weeklyGrowth: 0,
    monthlyGrowth: 0,
    linkClicks: 0,
    registrations: 0,
    conversionRate: 0,
    totalBonusUsd: 0,
    withdrawableReferralUsd: 0,
    totalWithdrawnReferralUsd: 0,
    levels: [
      { level: 1, pct: 10, count: 0, earnedUsd: 0, members: [] },
      { level: 2, pct: 5, count: 0, earnedUsd: 0, members: [] },
      { level: 3, pct: 3, count: 0, earnedUsd: 0, members: [] },
      { level: 4, pct: 1, count: 0, earnedUsd: 0, members: [] },
    ],
    feed: [],
  });

  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const loadNetwork = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/referrals/network?username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        const data = await res.json();
        setNetwork(data);
      }
    } catch (err) {
      console.error('Failed to load referral network:', err);
    }
  }, [username]);

  useEffect(() => {
    loadNetwork();
    const timer = setInterval(loadNetwork, 10000);
    return () => clearInterval(timer);
  }, [loadNetwork]);

  const referralUrl = `${window.location.origin}/?ref=${network.referralCode || 'VAULTX'}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(referralUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join VaultX PH',
          text: 'Create your VaultX PH account using my referral link:',
          url: referralUrl,
        });
        return;
      } catch {
        // user cancelled
      }
    }
    handleCopy();
  };

  const maxLevelCount = Math.max(1, ...network.levels.map((l) => l.count));

  return (
    <div className="vx-ref-page">
      {/* 1. Split Hero Command Banner */}
      <section className="vx-ref-hero" aria-label="Referral Command Center">
        <div className="vx-ref-hero-left">
          <div className="vx-active-eyebrow">
            <Link2 size={13} /> Referral Command Center
          </div>

          <div className="vx-ref-title-row">
            <h1>
              Grow Your <span style={{ color: 'var(--vx-gold)' }}>Network</span>
            </h1>
            <span className="vx-ref-id-pill">ID: {network.referralCode || 'N/A'}</span>
          </div>

          <div className="vx-ref-link-row">
            <div className="vx-ref-url-box" title={referralUrl}>
              {referralUrl}
            </div>
            <button
              type="button"
              className="vx-btn-primary"
              style={{ width: 'auto', height: 40, padding: '0 15px', flexShrink: 0 }}
              onClick={handleCopy}
            >
              {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="vx-ref-actions">
            <button
              type="button"
              className="vx-btn-ghost"
              style={{ height: 34, fontSize: '0.78rem' }}
              onClick={handleShare}
            >
              <Share2 size={14} /> Share Link
            </button>
            <button
              type="button"
              className="vx-btn-ghost"
              style={{ height: 34, fontSize: '0.78rem' }}
              onClick={() => setShowQr(true)}
            >
              <QrCode size={14} /> Show QR
            </button>
          </div>
        </div>

        {/* 4-Tier Commission Ladder */}
        <div className="vx-commission-ladder">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="vx-active-eyebrow">
              <Sparkles size={12} /> One-Time Activation Bonus
            </span>
            <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>Per Package</span>
          </div>
          <div className="vx-ladder-grid">
            {network.levels.map((lvl) => (
              <div key={lvl.level} className="vx-ladder-node">
                <small>{lvl.level === 1 ? 'Direct L1' : `Level ${lvl.level}`}</small>
                <strong>{lvl.pct}%</strong>
                <div style={{ fontSize: '0.68rem', color: 'var(--vx-success)', fontWeight: 700, marginTop: 3 }}>
                  +${Number(lvl.earnedUsd || 0).toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Executive KPI Strip */}
      <section className="vx-ref-kpi-grid" aria-label="Network KPIs">
        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-top">
            <span className="vx-ref-kpi-icon">
              <Users size={16} />
            </span>
            <span className="vx-ref-kpi-delta">+{network.weeklyGrowth} this week</span>
          </div>
          <div className="vx-ref-kpi-label">Direct Invites</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-gold)' }}>
            {network.directInvites}
          </div>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-top">
            <span className="vx-ref-kpi-icon">
              <Layers size={16} />
            </span>
            <span className="vx-ref-kpi-delta">+{network.monthlyGrowth} this month</span>
          </div>
          <div className="vx-ref-kpi-label">Total Team (L1–L4)</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-success)' }}>
            {network.teamSize}
          </div>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-top">
            <span className="vx-ref-kpi-icon">
              <Award size={16} />
            </span>
            {onNavigateWithdrawals && (
              <button
                type="button"
                className="vx-link-gold"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  fontSize: '0.72rem',
                }}
                onClick={onNavigateWithdrawals}
              >
                Withdraw →
              </button>
            )}
          </div>
          <div className="vx-ref-kpi-label">Withdrawable Referral</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-gold)' }}>
            ${Number(network.withdrawableReferralUsd || 0).toFixed(2)}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
            Total Earned: ${Number(network.totalBonusUsd || 0).toFixed(2)}
          </div>
        </article>

        <article className="vx-ref-kpi-card">
          <div className="vx-ref-kpi-top">
            <span className="vx-ref-kpi-icon">
              <TrendingUp size={16} />
            </span>
            <span className="vx-ref-kpi-delta" style={{ color: 'var(--vx-blue)' }}>
              {network.conversionRate}% conv.
            </span>
          </div>
          <div className="vx-ref-kpi-label">Total Withdrawn</div>
          <div className="vx-ref-kpi-value" style={{ color: 'var(--vx-text-primary)' }}>
            ${Number(network.totalWithdrawnReferralUsd || 0).toFixed(2)}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
            Referral payouts claimed
          </div>
        </article>
      </section>

      {/* 3. Bento Funnel & Level Breakdown */}
      <section className="vx-ref-bento" aria-label="Referral Analytics">
        <article className="vx-bento-panel">
          <div className="vx-active-eyebrow">
            <Activity size={13} /> Conversion Funnel
          </div>

          <div className="vx-funnel-grid">
            <div className="vx-funnel-step">
              <span>Link Clicks</span>
              <strong>{network.linkClicks}</strong>
            </div>
            <div className="vx-funnel-step">
              <span>Registrations</span>
              <strong>{network.registrations}</strong>
            </div>
            <div className="vx-funnel-step">
              <span>Conv. Rate</span>
              <strong style={{ color: 'var(--vx-gold)' }}>{network.conversionRate}%</strong>
            </div>
          </div>

          <div className="vx-growth-pills">
            <span style={{ color: 'var(--vx-text-muted)' }}>Weekly Growth</span>
            <strong style={{ color: 'var(--vx-success)' }}>+{network.weeklyGrowth}</strong>
            <span style={{ color: 'var(--vx-border-strong)' }}>|</span>
            <span style={{ color: 'var(--vx-text-muted)' }}>Monthly Growth</span>
            <strong style={{ color: 'var(--vx-gold)' }}>+{network.monthlyGrowth}</strong>
          </div>
        </article>

        <article className="vx-bento-panel">
          <div className="vx-active-eyebrow">
            <Layers size={13} /> 4-Level Network Structure
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {network.levels.map((lvl) => {
              const widthPct =
                lvl.count > 0
                  ? Math.max(12, Math.round((lvl.count / maxLevelCount) * 100))
                  : 4;
              return (
                <div key={lvl.level} className="vx-level-row">
                  <span style={{ color: 'var(--vx-text-secondary)' }}>
                    Level {lvl.level}{' '}
                    <small style={{ color: 'var(--vx-gold)', fontWeight: 700 }}>({lvl.pct}%)</small>
                  </span>
                  <strong>{lvl.count}</strong>
                  <div className="vx-level-bar-track">
                    <div className="vx-level-bar-fill" style={{ width: `${widthPct}%` }} />
                  </div>
                  <span className="vx-level-earned">+${Number(lvl.earnedUsd || 0).toFixed(2)}</span>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* 4. Real-Time Earnings Feed */}
      <section className="vx-feed-card" aria-label="Live Earnings Feed">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="vx-active-eyebrow">Live Earnings &amp; Network Feed</div>
          <span className="vx-network-pill" style={{ color: 'var(--vx-success)' }}>
            <span className="vx-pulse-dot" /> Real-Time
          </span>
        </div>

        {network.feed.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--vx-text-muted)' }}>
            Share your referral link above. New member joins and one-time package activation
            bonuses (10% / 5% / 3% / 1%) will appear here live.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {network.feed.map((ev) => (
              <div key={ev.id} className="vx-feed-row">
                <div className="vx-feed-left">
                  <span className="vx-ref-kpi-icon" style={{ flexShrink: 0 }}>
                    {ev.isDirect ? <Users size={15} /> : <Layers size={15} />}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.84rem',
                        fontWeight: 700,
                      }}
                    >
                      <span>{ev.title}</span>
                      <span className="vx-feed-badge">{ev.badge}</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                      {ev.subtitle}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div
                    style={{
                      fontSize: '0.88rem',
                      fontWeight: 800,
                      color: ev.amountUsd > 0 ? 'var(--vx-success)' : 'var(--vx-gold)',
                    }}
                  >
                    +${Number(ev.amountUsd).toFixed(2)}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    {timeAgo(ev.createdAt)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. My Organization Roster */}
      <section className="vx-org-card" aria-label="My Organization">
        <div className="vx-org-head">
          <div>
            <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
              <Users size={13} /> My Organization
            </div>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
              Direct Referrals ({network.levels[0]?.members?.length || 0})
            </h2>
          </div>
          <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
            Total Team: <strong style={{ color: 'var(--vx-gold)' }}>{network.teamSize}</strong>
          </span>
        </div>

        {(network.levels[0]?.members || []).length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--vx-text-muted)' }}>
            No direct referrals yet. Share your referral link to build your Level 1 team.
          </div>
        ) : (
          <div className="vx-org-direct-list">
            {network.levels[0].members.map((m) => (
              <div key={m.username} className="vx-org-member-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="vx-avatar" style={{ width: 30, height: 30, fontSize: '0.72rem' }}>
                    {m.username.slice(0, 2).toUpperCase()}
                  </span>
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>{m.username}</div>
                    <div
                      style={{
                        fontSize: '0.71rem',
                        color: 'var(--vx-text-muted)',
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    >
                      {m.referralCode}
                    </div>
                  </div>
                </div>

                <span
                  className="vx-feed-badge"
                  style={
                    m.isActivated
                      ? undefined
                      : {
                          background: 'rgba(226, 193, 133, 0.12)',
                          color: 'var(--vx-gold)',
                        }
                  }
                >
                  {m.isActivated ? 'Active Package' : 'Free Member'}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="vx-org-levels-grid">
          {network.levels.map((lvl) => {
            const dotColors = {
              1: '#E2C185',
              2: '#38BDF8',
              3: '#C084FC',
              4: '#34D399',
            };
            const members = lvl.members || [];
            return (
              <div key={`org-lvl-${lvl.level}`} className="vx-org-level-box">
                <div className="vx-org-level-title">
                  <span
                    className="vx-org-dot"
                    style={{ background: dotColors[lvl.level] || '#E2C185' }}
                  />
                  <span>
                    Level {lvl.level} ({members.length})
                  </span>
                </div>

                {members.length === 0 ? (
                  <span style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                    No members yet
                  </span>
                ) : (
                  members.map((m) => (
                    <div key={`${lvl.level}-${m.username}`} className="vx-org-chip" title={`${m.username} (${m.referralCode})`}>
                      {m.username} ({m.referralCode})
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Referral QR Modal */}
      {showQr && (
        <div className="vx-modal-backdrop" onClick={() => setShowQr(false)}>
          <div
            className="vx-modal-card"
            style={{ maxWidth: 380, gridTemplateColumns: '1fr', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vx-modal-head">
              <h3>
                Referral <span style={{ color: 'var(--vx-gold)' }}>QR Code</span>
              </h3>
              <button
                type="button"
                className="vx-icon-action"
                onClick={() => setShowQr(false)}
                aria-label="Close QR modal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="vx-qr-box">
              <div className="vx-qr-frame">
                <QRCodeSVG value={referralUrl} size={172} />
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--vx-text-muted)' }}>
                Scan to register with code{' '}
                <strong style={{ color: 'var(--vx-gold)' }}>{network.referralCode}</strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
