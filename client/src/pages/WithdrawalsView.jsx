import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  MailCheck,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import './WithdrawalsView.css';

export default function WithdrawalsView({ onNavigatePackages, onNavigateSecurity }) {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [packages, setPackages] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [payoutAccounts, setPayoutAccounts] = useState({
    usdtWallet: '',
    gcashNumber: '',
    gcashName: '',
  });
  const [referralStats, setReferralStats] = useState({
    withdrawableReferralUsd: 0,
    totalWithdrawnReferralUsd: 0,
    totalBonusUsd: 0,
  });
  const [minWithdrawUsd, setMinWithdrawUsd] = useState(5);
  const [phpRate, setPhpRate] = useState(58);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [payoutByPkg, setPayoutByPkg] = useState({});
  const [toast, setToast] = useState('');
  const [submittingUid, setSubmittingUid] = useState('');
  const [otpModal, setOtpModal] = useState(null); // { kind: 'package'|'referral', pkg?, method, account, amountUsd }
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpError, setOtpError] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const getWithdrawalProgress = (w) => {
    const st = w.status || 'completed';
    if (st === 'completed' || st === 'paid') return 1000;
    if (st === 'rejected') return 0;
    const elapsedSec = Math.max(0, (nowMs - new Date(w.createdAt).getTime()) / 1000);
    return Math.min(940, 180 + Math.floor(760 * (1 - Math.exp(-elapsedSec / 45))));
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4200);
  };

  const loadData = useCallback(async () => {
    try {
      const [catRes, pkgRes, wdRes, refRes, acctRes] = await Promise.all([
        fetch('/api/packages/catalog'),
        fetch(`/api/packages/my?username=${encodeURIComponent(username)}`),
        fetch(`/api/packages/withdrawals?username=${encodeURIComponent(username)}`),
        fetch(`/api/referrals/network?username=${encodeURIComponent(username)}`),
        fetch(`/api/auth/payout-accounts?username=${encodeURIComponent(username)}`),
      ]);
      if (catRes.ok) {
        const cat = await catRes.json();
        if (cat.settings?.minWithdrawUsd) setMinWithdrawUsd(cat.settings.minWithdrawUsd);
        if (cat.settings?.phpRate) setPhpRate(cat.settings.phpRate);
      }
      if (pkgRes.ok) {
        const pkgData = await pkgRes.json();
        setPackages(pkgData.items || []);
      }
      if (wdRes.ok) {
        const wdData = await wdRes.json();
        setWithdrawals(wdData.items || []);
      }
      if (refRes.ok) {
        const refData = await refRes.json();
        setReferralStats({
          withdrawableReferralUsd: refData.withdrawableReferralUsd || 0,
          totalWithdrawnReferralUsd: refData.totalWithdrawnReferralUsd || 0,
          totalBonusUsd: refData.totalBonusUsd || 0,
        });
      }
      if (acctRes.ok) {
        const acctData = await acctRes.json();
        if (acctData.accounts) setPayoutAccounts(acctData.accounts);
      }
    } catch (err) {
      console.error('Failed to load withdrawals:', err);
    }
  }, [username]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalWithdrawable = useMemo(
    () =>
      packages.reduce((sum, p) => sum + Number(p.availableProfitUsd || 0), 0) +
      Number(referralStats.withdrawableReferralUsd || 0),
    [packages, referralStats]
  );

  const getPayoutConfig = (uid) =>
    payoutByPkg[uid] || { method: 'USDT TRC20' };

  const updatePayoutConfig = (uid, patch) => {
    setPayoutByPkg((prev) => ({
      ...prev,
      [uid]: { ...getPayoutConfig(uid), ...patch },
    }));
  };

  const getConfiguredAccount = (method) => {
    if (method === 'USDT TRC20') return payoutAccounts.usdtWallet || '';
    if (method === 'GCash') {
      if (!payoutAccounts.gcashNumber) return '';
      return payoutAccounts.gcashName
        ? `${payoutAccounts.gcashNumber} (${payoutAccounts.gcashName})`
        : payoutAccounts.gcashNumber;
    }
    return '';
  };

  const requestWithdrawalOtp = async (targetInfo) => {
    setOtpError('');
    setOtpCode('');
    setOtpSending(true);
    try {
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          purpose: 'Withdrawal Authorization',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to send Email OTP.');
        return;
      }
      setOtpModal(targetInfo);
      showToast(data.message || 'Verification OTP sent to your email.');
    } catch {
      showToast('Network error while sending Email OTP.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleWithdraw = async (pkg) => {
    const cfg = getPayoutConfig(pkg.uid);
    const configuredAccount = getConfiguredAccount(cfg.method);
    if (!configuredAccount) {
      showToast(`Configure your ${cfg.method} receiving account in Account Settings first.`);
      return;
    }

    setSubmittingUid(pkg.uid);
    await requestWithdrawalOtp({
      kind: 'package',
      pkg,
      method: cfg.method,
      account: configuredAccount,
      amountUsd: Number(pkg.availableProfitUsd || 0),
    });
    setSubmittingUid('');
  };

  const handleWithdrawReferral = async () => {
    const cfg = getPayoutConfig('REF-BONUS');
    const configuredAccount = getConfiguredAccount(cfg.method);
    if (!configuredAccount) {
      showToast(`Configure your ${cfg.method} receiving account in Account Settings first.`);
      return;
    }

    setSubmittingUid('REF-BONUS');
    await requestWithdrawalOtp({
      kind: 'referral',
      method: cfg.method,
      account: configuredAccount,
      amountUsd: Number(referralStats.withdrawableReferralUsd || 0),
    });
    setSubmittingUid('');
  };

  const handleConfirmOtpWithdraw = async (e) => {
    e.preventDefault();
    if (!otpModal) return;
    if (otpCode.trim().length !== 6) {
      setOtpError('Please enter the 6-digit Email OTP.');
      return;
    }

    setOtpError('');
    const targetUid = otpModal.kind === 'referral' ? 'REF-BONUS' : otpModal.pkg.uid;
    setSubmittingUid(targetUid);
    try {
      const url =
        otpModal.kind === 'referral'
          ? '/api/referrals/withdraw'
          : `/api/packages/${otpModal.pkg.uid}/withdraw`;
      const payload =
        otpModal.kind === 'referral'
          ? {
              username,
              payoutMethod: otpModal.method,
              payoutAccount: otpModal.account,
              otp: otpCode.trim(),
            }
          : {
              payoutMethod: otpModal.method,
              payoutAccount: otpModal.account,
              otp: otpCode.trim(),
            };

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpError(data.message || 'Unable to verify OTP or process withdrawal.');
        return;
      }

      setOtpModal(null);
      setOtpCode('');
      showToast(data.message || 'Withdrawal submitted for Admin approval.');
      await loadData();
    } catch {
      setOtpError('Network error while processing withdrawal.');
    } finally {
      setSubmittingUid('');
    }
  };

  return (
    <div className="vx-wd-page">
      {toast && (
        <div className="vx-alert is-info" role="status">
          <Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{toast}</span>
        </div>
      )}

      {/* Hero Banner */}
      <section className="vx-vault-hero">
        <div>
          <div className="vx-active-eyebrow">
            <Wallet size={13} /> Per-Package Payouts
          </div>
          <h1>
            Withdraw <span style={{ color: 'var(--vx-gold)' }}>Earnings</span>
          </h1>
          <p>
            Withdrawals are processed per package so you have full visibility into which
            package&apos;s daily rate resets back to its starting rate.
          </p>
        </div>

        <div className="vx-active-kpis">
          <div className="vx-kpi-chip">
            <span>Total Withdrawable</span>
            <strong>${totalWithdrawable.toFixed(2)}</strong>
          </div>
          <div className="vx-kpi-chip">
            <span>Min. Per Package</span>
            <strong>${Number(minWithdrawUsd).toFixed(2)}</strong>
          </div>
        </div>
      </section>

      {/* Section 1: Referral Network Withdrawal */}
      {(() => {
        const refAvail = Number(referralStats.withdrawableReferralUsd || 0);
        const canWdRef = refAvail >= minWithdrawUsd;
        const refCfg = getPayoutConfig('REF-BONUS');
        return (
          <section className="vx-vault-ledger" aria-label="Referral Network Withdrawal">
            <div className="vx-ledger-head">
              <div>
                <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
                  <Sparkles size={12} /> Commission Payouts
                </div>
                <h2>Referral Network Withdrawal</h2>
              </div>
              <span className="vx-feed-badge">No Package Rate Reset</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14,
                alignItems: 'center',
              }}
            >
              <div className="vx-slot-metric-box is-rate" style={{ padding: '14px 16px' }}>
                <small>Withdrawable Referral Earnings</small>
                <strong style={{ fontSize: '1.45rem' }}>${refAvail.toFixed(2)}</strong>
                <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
                  Total Withdrawn: ${Number(referralStats.totalWithdrawnReferralUsd || 0).toFixed(2)}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <select
                  className="vx-wd-select"
                  value={refCfg.method}
                  onChange={(e) => updatePayoutConfig('REF-BONUS', { method: e.target.value })}
                  aria-label="Payout method for Referral Network"
                >
                  <option value="USDT TRC20">USDT (TRC20)</option>
                  <option value="GCash">GCash</option>
                </select>

                {refCfg.method === 'GCash' && (
                  <div style={{ fontSize: '0.71rem', color: 'var(--vx-gold)', fontWeight: 600 }}>
                    ₱6.00 GCash withdrawal fee applies per payout
                    {refAvail > 0 && ` • Est. Net: ₱${Math.max(0, refAvail * phpRate - 6).toFixed(2)}`}
                  </div>
                )}

                {getConfiguredAccount(refCfg.method) ? (
                  <div
                    className="vx-input no-icon"
                    style={{
                      height: 36,
                      fontSize: '0.78rem',
                      display: 'flex',
                      alignItems: 'center',
                      color: 'var(--vx-gold)',
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    {getConfiguredAccount(refCfg.method)}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ height: 36, fontSize: '0.74rem', justifyContent: 'center', borderColor: 'rgba(226,193,133,0.4)', color: 'var(--vx-gold)' }}
                    onClick={onNavigateSecurity}
                  >
                    Configure {refCfg.method} in Account Settings →
                  </button>
                )}
              </div>

              <button
                type="button"
                className="vx-btn-primary"
                style={{ height: 42, fontSize: '0.84rem' }}
                disabled={!canWdRef || !getConfiguredAccount(refCfg.method) || submittingUid === 'REF-BONUS'}
                onClick={handleWithdrawReferral}
              >
                {submittingUid === 'REF-BONUS'
                  ? 'Processing...'
                  : !getConfiguredAccount(refCfg.method)
                    ? `Configure ${refCfg.method} First`
                    : canWdRef
                      ? `Withdraw Referral ($${refAvail.toFixed(2)})`
                      : `Min $${Number(minWithdrawUsd).toFixed(2)} Required`}
              </button>
            </div>
          </section>
        );
      })()}

      {/* Section 2: Per-Package Withdrawals */}
      <div className="vx-section-bar">
        <h2 className="vx-section-title">Per-Package Withdrawals</h2>
        <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
          {packages.length} {packages.length === 1 ? 'package' : 'packages'}
        </span>
      </div>

      {packages.length === 0 ? (
        <div
          style={{
            padding: 24,
            borderRadius: 16,
            background: '#0c1320',
            border: '1px dashed var(--vx-border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <span style={{ fontSize: '0.86rem', color: 'var(--vx-text-muted)' }}>
            No active packages found. Activate a package to start earning withdrawable rewards.
          </span>
          <button
            type="button"
            className="vx-btn-primary"
            style={{ width: 'auto', padding: '0 16px', height: 38 }}
            onClick={onNavigatePackages}
          >
            Browse Packages <ArrowRight size={14} />
          </button>
        </div>
      ) : (
        <section className="vx-wd-grid" aria-label="Withdraw per package">
          {packages.map((pkg) => {
            const avail = Number(pkg.availableProfitUsd || 0);
            const canWithdraw = avail >= minWithdrawUsd && pkg.status !== 'pending_approval';
            const willReset = Number(pkg.currentRate) > Number(pkg.startingRate);
            const cfg = getPayoutConfig(pkg.uid);

            return (
              <article
                key={pkg.uid}
                className={`vx-wd-card ${canWithdraw ? 'is-ready' : ''}`}
              >
                <div className="vx-slot-top">
                  <span className="vx-slot-tier">
                    {pkg.packageName} • ${Number(pkg.amountUsd).toLocaleString()}
                  </span>
                  <span className="vx-owned-pill">{pkg.uid}</span>
                </div>

                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>
                    Available Profit
                  </div>
                  <div className="vx-slot-amount" style={{ color: 'var(--vx-gold)' }}>
                    ${avail.toFixed(2)}
                  </div>
                </div>

                {pkg.status === 'active' && (
                  <div className={`vx-wd-reset-banner ${willReset ? 'is-warn' : 'is-base'}`}>
                    {willReset ? <AlertTriangle size={14} style={{ flexShrink: 0 }} /> : <RotateCcw size={13} style={{ flexShrink: 0 }} />}
                    <span>
                      {willReset
                        ? `Withdrawing resets this package's rate: ${Number(pkg.currentRate).toFixed(2)}% → ${Number(pkg.startingRate).toFixed(2)}%`
                        : `Currently at starting rate (${Number(pkg.startingRate).toFixed(2)}%)`}
                    </span>
                  </div>
                )}

                <div className="vx-wd-controls">
                  <select
                    className="vx-wd-select"
                    value={cfg.method}
                    onChange={(e) => updatePayoutConfig(pkg.uid, { method: e.target.value })}
                    aria-label={`Payout method for ${pkg.packageName}`}
                  >
                    <option value="USDT TRC20">USDT (TRC20)</option>
                    <option value="GCash">GCash (₱6 Fee)</option>
                  </select>

                  {cfg.method === 'GCash' && (
                    <div style={{ fontSize: '0.71rem', color: 'var(--vx-gold)', fontWeight: 600 }}>
                      ₱6.00 GCash withdrawal fee applies
                      {avail > 0 && ` • Est. Net: ₱${Math.max(0, avail * phpRate - 6).toFixed(2)}`}
                    </div>
                  )}

                  {getConfiguredAccount(cfg.method) ? (
                    <div
                      className="vx-input no-icon"
                      style={{
                        height: 36,
                        fontSize: '0.78rem',
                        display: 'flex',
                        alignItems: 'center',
                        color: 'var(--vx-gold)',
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    >
                      {getConfiguredAccount(cfg.method)}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 36, fontSize: '0.74rem', justifyContent: 'center', borderColor: 'rgba(226,193,133,0.4)', color: 'var(--vx-gold)' }}
                      onClick={onNavigateSecurity}
                    >
                      Configure {cfg.method} in Account Settings →
                    </button>
                  )}

                  <button
                    type="button"
                    className="vx-btn-primary"
                    style={{ height: 38, fontSize: '0.8rem' }}
                    disabled={!canWithdraw || !getConfiguredAccount(cfg.method) || submittingUid === pkg.uid}
                    onClick={() => handleWithdraw(pkg)}
                  >
                    {submittingUid === pkg.uid
                      ? 'Processing...'
                      : !getConfiguredAccount(cfg.method)
                        ? `Configure ${cfg.method} First`
                        : canWithdraw
                          ? `Withdraw $${avail.toFixed(2)}`
                          : pkg.status === 'pending_approval'
                            ? 'Pending Approval'
                            : `Min $${Number(minWithdrawUsd).toFixed(2)} Required`}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Withdrawal History */}
      <section className="vx-vault-ledger" aria-label="Package Withdrawal History">
        <div className="vx-ledger-head">
          <h2>Recent Package Withdrawals</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--vx-text-muted)' }}>
            {withdrawals.length} {withdrawals.length === 1 ? 'payout' : 'payouts'}
          </span>
        </div>

        {withdrawals.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--vx-text-muted)' }}>
            No withdrawals recorded yet.
          </div>
        ) : (
          <div className="vx-ledger-table">
            <div className="vx-ledger-row is-header">
              <span>Payout ID</span>
              <span>Package</span>
              <span>Amount</span>
              <span>Destination</span>
              <span>Rate Reset</span>
              <span>Status</span>
            </div>

            {withdrawals.map((w) => {
              const st = w.status || 'completed';
              const prog = getWithdrawalProgress(w);
              const pct = Math.round((prog / 1000) * 100);
              return (
                <div key={w.id} className="vx-ledger-row">
                  <strong>{w.id}</strong>
                  <span>
                    {w.packageName} ({w.packageUid})
                  </span>
                  <div>
                    <strong style={{ color: 'var(--vx-gold)' }}>${Number(w.amountUsd).toFixed(2)}</strong>
                    {w.payoutMethod === 'GCash' && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--vx-text-muted)' }}>
                        −₱{w.feePhp || 6} fee{w.netPhp ? ` (Net ₱${Number(w.netPhp).toLocaleString()})` : ''}
                      </div>
                    )}
                  </div>
                  <span style={{ color: 'var(--vx-text-muted)' }}>
                    {w.payoutMethod} • {w.payoutAccount}
                  </span>
                  <span>
                    {w.type === 'referral'
                      ? 'No Reset'
                      : `${Number(w.previousRate).toFixed(2)}% → ${Number(w.resetRate).toFixed(2)}%`}
                  </span>
                  <div style={{ minWidth: 145 }}>
                    {st === 'completed' || st === 'paid' ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: 'var(--vx-success)',
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={13} /> 1000 / 1000 • Paid
                      </span>
                    ) : st === 'rejected' ? (
                      <span style={{ color: '#f87171', fontWeight: 700 }}>Rejected</span>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontFamily: 'ui-monospace, monospace', color: 'var(--vx-gold)', fontWeight: 700 }}>
                          <span>{w.payoutMethod === 'GCash' ? 'Processing GCash' : 'Withdrawing Crypto'}</span>
                          <span>{prog} / 1000</span>
                        </div>
                        <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, var(--vx-gold-deep), var(--vx-gold))', transition: 'width 0.8s ease' }} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Email OTP Authorization Modal */}
      {otpModal && (
        <div className="vx-modal-backdrop" role="dialog" aria-modal="true" aria-label="Withdrawal OTP Verification">
          <div className="vx-modal-card" style={{ maxWidth: 460, gridTemplateColumns: '1fr', padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div className="vx-active-eyebrow" style={{ marginBottom: 0 }}>
                <MailCheck size={14} /> Withdrawal OTP Verification
              </div>
              <button
                type="button"
                className="vx-icon-action"
                onClick={() => {
                  setOtpModal(null);
                  setOtpCode('');
                  setOtpError('');
                }}
                aria-label="Close OTP modal"
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'rgba(14, 22, 36, 0.85)',
                border: '1px solid rgba(226, 193, 133, 0.25)',
                marginBottom: 14,
                fontSize: '0.8rem',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--vx-text-muted)' }}>Source</span>
                <strong>
                  {otpModal.kind === 'referral'
                    ? 'Referral Network Earnings'
                    : `${otpModal.pkg.packageName} (${otpModal.pkg.uid})`}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--vx-text-muted)' }}>Amount</span>
                <strong style={{ color: 'var(--vx-gold)' }}>${otpModal.amountUsd.toFixed(2)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--vx-text-muted)' }}>Channel</span>
                <strong>{otpModal.method}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--vx-text-muted)' }}>Destination</span>
                <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.74rem', wordBreak: 'break-all', textAlign: 'right' }}>
                  {otpModal.account}
                </span>
              </div>
              {otpModal.method === 'GCash' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--vx-gold)', fontSize: '0.74rem' }}>
                  <span>GCash Withdrawal Fee</span>
                  <strong>₱6.00 (Est. Net ₱{Math.max(0, otpModal.amountUsd * phpRate - 6).toFixed(2)})</strong>
                </div>
              )}
            </div>

            <form onSubmit={handleConfirmOtpWithdraw} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="vx-field" style={{ marginBottom: 0 }}>
                <label className="vx-label" htmlFor="withdrawOtpInput">
                  Enter 6-Digit Email OTP
                </label>
                <input
                  id="withdrawOtpInput"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="vx-input no-icon"
                  style={{ fontFamily: 'ui-monospace, monospace', fontSize: '1.05rem', letterSpacing: '0.2em', textAlign: 'center' }}
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  autoFocus
                  required
                />
              </div>

              {otpError && (
                <div className="vx-alert is-error" role="alert">
                  <span>{otpError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="submit"
                  className="vx-btn-primary"
                  style={{ flex: 1, height: 40 }}
                  disabled={Boolean(submittingUid) || otpSending}
                >
                  {submittingUid ? 'Submitting...' : 'Verify OTP & Withdraw'}
                </button>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ height: 40 }}
                  disabled={otpSending}
                  onClick={() => requestWithdrawalOtp(otpModal)}
                >
                  {otpSending ? 'Sending...' : 'Resend OTP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

