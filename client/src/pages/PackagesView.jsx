import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Gem,
  Layers,
  Plus,
  QrCode,
  Shield,
  Sparkles,
  Sprout,
  Star,
  TrendingUp,
  Upload,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import './PackagesView.css';

const ICON_BY_SLUG = {
  trial: Award,
  starter: Sprout,
  builder: Layers,
  trader: TrendingUp,
  pro: Zap,
  elite: Star,
  executive: Shield,
  titan: Gem,
  imperial: Crown,
};

function formatCountdown(targetIso, nowMs) {
  if (!targetIso) return '00:00:00';
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const hrs = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export default function PackagesView({ onNavigateWithdrawals }) {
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
  const [settings, setSettings] = useState({
    incrementDays: 5,
    maxEarningPct: 300,
    minWithdrawUsd: 5,
    cryptoWalletAddress: 'TNSXVM4Krrtr2P2kem6CsmQpWoRhnSaD2J',
    phpRate: 58,
  });
  const [myPackages, setMyPackages] = useState([]);
  const [toast, setToast] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Purchase modal state
  const [selectedPkg, setSelectedPkg] = useState(null);
  const [isClosingModal, setIsClosingModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('crypto_trc20'); // 'crypto_trc20' | 'gcash_api'
  const [txid, setTxid] = useState('');
  const [receiptFile, setReceiptFile] = useState(null); // { name, dataUrl }
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const loadData = useCallback(async () => {
    try {
      const [catRes, myRes] = await Promise.all([
        fetch('/api/packages/catalog'),
        fetch(`/api/packages/my?username=${encodeURIComponent(username)}`),
      ]);
      if (catRes.ok) {
        const catData = await catRes.json();
        setPackages(catData.packages || []);
        if (catData.settings) setSettings(catData.settings);
      }
      if (myRes.ok) {
        const myData = await myRes.json();
        setMyPackages(myData.items || []);
      }
    } catch (err) {
      console.error('Failed to load packages:', err);
    }
  }, [username]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const ownedCountBySlug = useMemo(() => {
    const map = {};
    for (const item of myPackages) {
      map[item.packageSlug] = (map[item.packageSlug] || 0) + 1;
    }
    return map;
  }, [myPackages]);

  const totalPrincipal = useMemo(
    () =>
      myPackages
        .filter((p) => p.status === 'active')
        .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0),
    [myPackages]
  );

  const totalAvailableProfit = useMemo(
    () => myPackages.reduce((sum, p) => sum + Number(p.availableProfitUsd || 0), 0),
    [myPackages]
  );

  const openModal = (pkg) => {
    setIsClosingModal(false);
    setSelectedPkg(pkg);
    setPaymentMethod('crypto_trc20');
    setTxid('');
    setReceiptFile(null);
    setCopied(false);
    setModalError('');
  };

  const closeModal = () => {
    setIsClosingModal(true);
    setTimeout(() => {
      setSelectedPkg(null);
      setIsClosingModal(false);
    }, 190);
  };

  const handleCopyWallet = () => {
    navigator.clipboard?.writeText(settings.cryptoWalletAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleReceiptChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setModalError('Please upload an image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setModalError('Receipt image must be under 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptFile({ name: file.name, dataUrl: String(reader.result || '') });
      setModalError('');
    };
    reader.readAsDataURL(file);
  };

  const handlePurchase = async (e) => {
    e?.preventDefault();
    setModalError('');

    if (paymentMethod === 'crypto_trc20') {
      if (!txid.trim()) {
        setModalError('Please enter your TRC20 Transaction Hash (TXID).');
        return;
      }
      if (!receiptFile?.dataUrl) {
        setModalError('Please upload a photo of your USDT payment receipt.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/packages/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          packageSlug: selectedPkg.slug,
          paymentMethod,
          paymentReference: paymentMethod === 'crypto_trc20' ? txid.trim() : undefined,
          receiptImage: paymentMethod === 'crypto_trc20' ? receiptFile?.dataUrl : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.message || 'Purchase failed.');
        return;
      }
      setSelectedPkg(null);
      showToast(data.message);
      await loadData();
    } catch {
      setModalError('Network error while submitting purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveDev = async (uid) => {
    const res = await fetch(`/api/packages/${uid}/approve`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message);
      await loadData();
    }
  };

  const handleSimulateDay = async (uid) => {
    const res = await fetch(`/api/packages/${uid}/simulate-day`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message);
      await loadData();
    }
  };

  const handleWithdrawProfit = async (uid) => {
    const res = await fetch(`/api/packages/${uid}/withdraw`, { method: 'POST' });
    const data = await res.json();
    showToast(data.message);
    if (res.ok) {
      await loadData();
    }
  };

  return (
    <div className="vx-pkg-page">
      {toast && (
        <div className="vx-alert is-info" role="status">
          <Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{toast}</span>
        </div>
      )}

      {/* Emphasized My Active Packages */}
      <section className="vx-active-hero" aria-label="My Active Packages">
        <div className="vx-active-header">
          <div className="vx-active-title-wrap">
            <span className="vx-active-eyebrow">
              <Sparkles size={13} /> Multi-Package Portfolio
            </span>
            <h1 className="vx-active-title">
              My Active Packages ({myPackages.length})
            </h1>
          </div>

          <div className="vx-active-kpis">
            <div className="vx-kpi-chip">
              <span>Active Principal</span>
              <strong>${totalPrincipal.toLocaleString()}</strong>
            </div>
            <div className="vx-kpi-chip">
              <span>Available Profit</span>
              <strong>${totalAvailableProfit.toFixed(2)}</strong>
            </div>
          </div>
        </div>

        {myPackages.length === 0 ? (
          <div
            style={{
              padding: '18px 16px',
              borderRadius: 12,
              background: 'rgba(7, 11, 18, 0.5)',
              border: '1px dashed var(--vx-border-strong)',
              fontSize: '0.84rem',
              color: 'var(--vx-text-muted)',
            }}
          >
            No packages purchased yet. Choose any tier below—pay via{' '}
            <strong style={{ color: 'var(--vx-text-primary)' }}>USDT TRC20</strong> (Admin
            verified) or{' '}
            <strong style={{ color: 'var(--vx-gold)' }}>GCash Payment API</strong> (instant Day 1
            activation).
          </div>
        ) : (
          <div className="vx-active-grid">
            {myPackages.map((item) => {
              const capPct = Math.min(
                100,
                Math.round((item.totalEarnedUsd / item.maxEarningUsd) * 100)
              );
              return (
                <article key={item.uid} className="vx-active-slot">
                  {/* Top Header */}
                  <div className="vx-slot-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span className="vx-slot-tier">{item.packageName}</span>
                      <span
                        style={{
                          fontSize: '0.66rem',
                          color: 'var(--vx-text-muted)',
                          fontFamily: 'ui-monospace, monospace',
                        }}
                      >
                        {item.uid}
                      </span>
                    </div>
                    {item.status === 'active' && (
                      <span className="vx-live-pill">
                        <span className="vx-live-dot" /> Active • Day {item.daysElapsed}
                      </span>
                    )}
                    {item.status === 'pending_approval' && (
                      <span className="vx-status-pending">
                        <Clock size={11} /> Pending
                      </span>
                    )}
                    {item.status === 'completed' && (
                      <span className="vx-status-completed">Completed</span>
                    )}
                  </div>

                  {/* 2-Column Principal & Current Rate */}
                  <div className="vx-slot-metrics">
                    <div className="vx-slot-metric-box">
                      <small>Principal</small>
                      <strong>${Number(item.amountUsd).toLocaleString()}</strong>
                    </div>
                    <div className="vx-slot-metric-box is-rate">
                      <small>Current Rate</small>
                      <strong>
                        {Number(item.currentRate).toFixed(2)}%
                        <span style={{ fontSize: '0.68rem', fontWeight: 500, color: 'var(--vx-text-muted)' }}>
                          {' '}
                          / {Number(item.maxRate).toFixed(2)}%
                        </span>
                      </strong>
                    </div>
                  </div>

                  {/* Prominent Current Withdrawable Earning */}
                  <div className="vx-slot-withdrawable-box">
                    <div>
                      <small>Withdrawable Earning</small>
                      <span style={{ fontSize: '0.68rem', color: 'var(--vx-text-muted)' }}>
                        Min: ${Number(item.minWithdrawUsd ?? settings.minWithdrawUsd ?? 5).toFixed(2)}
                      </span>
                    </div>
                    <strong>${Number(item.availableProfitUsd || 0).toFixed(2)}</strong>
                  </div>

                  {/* 300% Cap Progress */}
                  <div className="vx-slot-progress-wrap">
                    <div className="vx-slot-rate-line">
                      <span>
                        Earned:{' '}
                        <strong style={{ color: 'var(--vx-success)' }}>
                          ${Number(item.totalEarnedUsd).toFixed(2)}
                        </strong>
                      </span>
                      <span>
                        Cap: ${Number(item.maxEarningUsd).toLocaleString()} ({item.maxEarningPct}%)
                      </span>
                    </div>
                    <div className="vx-rate-bar-track">
                      <div className="vx-rate-bar-fill" style={{ width: `${capPct}%` }} />
                    </div>
                  </div>

                  {/* Streak & Live Countdown Strip */}
                  <div className="vx-slot-meta-strip">
                    <span style={{ color: 'var(--vx-text-muted)' }}>
                      Streak:{' '}
                      <strong style={{ color: 'var(--vx-text-primary)' }}>
                        {item.streakDays}/{item.incrementDays}d
                      </strong>
                    </span>
                    <span
                      style={{
                        fontFamily: 'ui-monospace, monospace',
                        color: item.status === 'active' ? 'var(--vx-gold)' : 'var(--vx-text-muted)',
                        fontWeight: item.status === 'active' ? 700 : 500,
                      }}
                    >
                      {item.status === 'active' && item.nextAccrualAt
                        ? `Next: ${formatCountdown(item.nextAccrualAt, nowMs)}`
                        : item.paymentMethod === 'gcash_api'
                          ? 'GCash API'
                          : 'USDT TRC20'}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="vx-slot-actions">
                    {item.status === 'pending_approval' && (
                      <div
                        style={{
                          width: '100%',
                          textAlign: 'center',
                          fontSize: '0.73rem',
                          color: 'var(--vx-warning)',
                          padding: '6px 0',
                        }}
                      >
                        Awaiting Admin Verification
                      </div>
                    )}
                    {item.status === 'active' && (
                      <button
                        type="button"
                        className="vx-mini-btn is-gold"
                        onClick={() =>
                          onNavigateWithdrawals
                            ? onNavigateWithdrawals(item.uid)
                            : handleWithdrawProfit(item.uid)
                        }
                      >
                        Withdraw (${Number(item.availableProfitUsd).toFixed(2)})
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Clean Progression Strip + Package Catalog */}
      <div className="vx-section-bar">
        <h2 className="vx-section-title">Available Activation Packages</h2>
        <div className="vx-progression-strip">
          <span>
            <strong>5-Day</strong> Hold Progression
          </span>
          <span>•</span>
          <span>
            <strong>300%</strong> Max Earning Cap
          </span>
          <span>•</span>
          <span>
            <strong>10% / 5% / 3% / 1%</strong> 4-Level Referral
          </span>
        </div>
      </div>

      {/* Minimalist 9-Tier Grid */}
      <section className="vx-tiers-grid" aria-label="Available VaultX Packages">
        {packages.map((pkg) => {
          const Icon = ICON_BY_SLUG[pkg.slug] || Layers;
          const ownedCount = ownedCountBySlug[pkg.slug] || 0;
          const isImperial = pkg.slug === 'imperial';
          const ratioPct = Math.round((pkg.startingRate / pkg.maxRate) * 100);

          return (
            <article
              key={pkg.slug}
              className={`vx-tier-card ${pkg.isPopular ? 'is-popular' : ''} ${
                isImperial ? 'is-imperial' : ''
              }`}
            >
              {pkg.isPopular && <span className="vx-tier-ribbon">Popular</span>}
              {isImperial && <span className="vx-tier-ribbon">Max Tier</span>}

              <div className="vx-tier-head">
                <div className="vx-tier-name-wrap">
                  <span className="vx-tier-icon">
                    <Icon size={15} />
                  </span>
                  <span className="vx-tier-name">{pkg.name}</span>
                </div>
                {ownedCount > 0 && <span className="vx-owned-pill">×{ownedCount}</span>}
              </div>

              <div className="vx-tier-price">${Number(pkg.priceUsd).toLocaleString()}</div>

              <div className="vx-tier-rates">
                <div className="vx-rate-row">
                  <span>Daily Rate</span>
                  <strong>
                    {pkg.startingRate === pkg.maxRate
                      ? `${Number(pkg.startingRate).toFixed(2)}% fixed`
                      : `${Number(pkg.startingRate).toFixed(2)}% → ${Number(pkg.maxRate).toFixed(2)}%`}
                  </strong>
                </div>
                <div className="vx-rate-bar-track" style={{ height: 3 }}>
                  <div className="vx-rate-bar-fill" style={{ width: `${ratioPct}%` }} />
                </div>
              </div>

              <div className="vx-tier-channels">USDT TRC20 • GCash API</div>

              <button type="button" className="vx-tier-btn" onClick={() => openModal(pkg)}>
                {ownedCount > 0 ? (
                  <>
                    <Plus size={14} /> Add Another
                  </>
                ) : (
                  <>
                    Activate <ArrowRight size={14} />
                  </>
                )}
              </button>
            </article>
          );
        })}
      </section>

      {/* Dual-Payment Activation Modal */}
      {selectedPkg && (
        <div
          className={`vx-modal-backdrop ${isClosingModal ? 'is-closing' : ''}`}
          onClick={closeModal}
        >
          <div className="vx-modal-card" onClick={(e) => e.stopPropagation()}>
            {/* Left Package Details Card */}
            <div className="vx-modal-info">
              <div>
                <div className="vx-active-eyebrow" style={{ marginBottom: 8 }}>
                  <Sparkles size={13} /> Package Overview
                </div>
                <h3 style={{ margin: '0 0 4px', fontSize: '1.35rem', fontWeight: 800 }}>
                  {selectedPkg.name.toUpperCase()}{' '}
                  <span style={{ color: 'var(--vx-gold)' }}>
                    ${Number(selectedPkg.priceUsd).toLocaleString()}
                  </span>
                </h3>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                  Terms lock permanently upon activation and remain immutable.
                </p>
              </div>

              <div className="vx-detail-list">
                <div className="vx-detail-item">
                  <span>Investment Principal</span>
                  <strong>${Number(selectedPkg.priceUsd).toLocaleString()}.00</strong>
                </div>
                <div className="vx-detail-item">
                  <span>Starting Rate (Day 1)</span>
                  <strong className="is-gold">
                    {Number(selectedPkg.startingRate).toFixed(2)}% ($
                    {((selectedPkg.priceUsd * selectedPkg.startingRate) / 100).toFixed(2)}/day)
                  </strong>
                </div>
                <div className="vx-detail-item">
                  <span>Max Rate ({settings.incrementDays}d Hold)</span>
                  <strong className="is-gold">
                    {Number(selectedPkg.maxRate).toFixed(2)}% ($
                    {((selectedPkg.priceUsd * selectedPkg.maxRate) / 100).toFixed(2)}/day)
                  </strong>
                </div>
                <div className="vx-detail-item">
                  <span>Max Earning Cap ({settings.maxEarningPct}%)</span>
                  <strong>
                    ${((selectedPkg.priceUsd * settings.maxEarningPct) / 100).toLocaleString()}
                  </strong>
                </div>
                <div className="vx-detail-item">
                  <span>Min. Daily Withdrawal</span>
                  <strong>${Number(settings.minWithdrawUsd).toFixed(2)}</strong>
                </div>
              </div>

              <div>
                <div className="vx-label" style={{ marginBottom: 6, fontSize: '0.72rem' }}>
                  One-Time Referral Bonus (Per Activation)
                </div>
                <div className="vx-ref-chips">
                  <div className="vx-ref-chip">
                    <small>Direct</small>
                    <strong>10%</strong>
                  </div>
                  <div className="vx-ref-chip">
                    <small>2nd Lvl</small>
                    <strong>5%</strong>
                  </div>
                  <div className="vx-ref-chip">
                    <small>3rd Lvl</small>
                    <strong>3%</strong>
                  </div>
                  <div className="vx-ref-chip">
                    <small>4th Lvl</small>
                    <strong>1%</strong>
                  </div>
                </div>
              </div>

              <div className="vx-modal-note">
                {paymentMethod === 'crypto_trc20' ? (
                  <>
                    <strong style={{ color: 'var(--vx-gold)' }}>Crypto Verification:</strong>{' '}
                    Day 1 begins once Admin verifies your TXID. Withdrawing profit resets your daily
                    rate back to {Number(selectedPkg.startingRate).toFixed(2)}%.
                  </>
                ) : (
                  <>
                    <strong style={{ color: 'var(--vx-gold)' }}>GCash Deposit (Test Mode):</strong>{' '}
                    Includes a <strong style={{ color: 'var(--vx-gold)' }}>1.1% deposit fee</strong>.
                    Submitted deposits require Admin approval while payment gateway API is disabled for testing.
                  </>
                )}
              </div>
            </div>

            {/* Right Payment Panel */}
            <div className="vx-modal-pay">
              <div className="vx-modal-head">
                <div>
                  <div className="vx-active-eyebrow" style={{ marginBottom: 3 }}>
                    Payment Method
                  </div>
                  <h3>Complete Activation</h3>
                </div>
                <button
                  type="button"
                  className="vx-icon-action"
                  onClick={closeModal}
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="vx-channel-tabs">
                <button
                  type="button"
                  className={`vx-channel-tab ${
                    paymentMethod === 'crypto_trc20' ? 'is-active' : ''
                  }`}
                  onClick={() => {
                    setPaymentMethod('crypto_trc20');
                    setModalError('');
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Wallet size={14} /> USDT • TRC20
                </button>
                <button
                  type="button"
                  className={`vx-channel-tab ${paymentMethod === 'gcash_api' ? 'is-active' : ''}`}
                  onClick={() => {
                    setPaymentMethod('gcash_api');
                    setModalError('');
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <QrCode size={14} /> GCash (+1.1% Fee)
                </button>
              </div>

              {paymentMethod === 'crypto_trc20' ? (
                <form
                  onSubmit={handlePurchase}
                  style={{ display: 'flex', flexDirection: 'column', gap: 11 }}
                >
                  <div className="vx-qr-box">
                    <div className="vx-qr-frame">
                      <QRCodeSVG value={settings.cryptoWalletAddress} size={132} />
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>
                      VaultX USDT TRC20 Wallet (Requires Admin Approval)
                    </div>
                    <div className="vx-wallet-mono">{settings.cryptoWalletAddress}</div>
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 32, fontSize: '0.76rem' }}
                      onClick={handleCopyWallet}
                    >
                      {copied ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                      {copied ? 'Copied Wallet Address' : 'Copy Wallet Address'}
                    </button>
                  </div>

                  <div className="vx-field">
                    <label className="vx-label" htmlFor="txidInput">
                      TRC20 Transaction Hash (TXID)
                    </label>
                    <input
                      id="txidInput"
                      type="text"
                      className="vx-input no-icon"
                      placeholder="Paste your TRON TXID"
                      value={txid}
                      onChange={(e) => setTxid(e.target.value)}
                      required
                    />
                  </div>

                  <div className="vx-field">
                    <span className="vx-label">Receipt Photo</span>
                    <label className="vx-upload-box" htmlFor="receiptInput">
                      <input
                        id="receiptInput"
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={handleReceiptChange}
                      />
                      <div className="vx-upload-meta">
                        {receiptFile ? (
                          <img
                            src={receiptFile.dataUrl}
                            alt="Receipt preview"
                            className="vx-upload-thumb"
                          />
                        ) : (
                          <Upload size={16} color="var(--vx-gold)" style={{ flexShrink: 0 }} />
                        )}
                        <span className="vx-upload-text">
                          {receiptFile ? receiptFile.name : 'Upload USDT receipt screenshot (PNG/JPG)'}
                        </span>
                      </div>
                      {receiptFile && (
                        <button
                          type="button"
                          className="vx-icon-action"
                          style={{ width: 26, height: 26 }}
                          onClick={(ev) => {
                            ev.preventDefault();
                            setReceiptFile(null);
                          }}
                          aria-label="Remove receipt photo"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </label>
                  </div>

                  {modalError && (
                    <div className="vx-alert is-error" role="alert">
                      <span>{modalError}</span>
                    </div>
                  )}

                  <button type="submit" className="vx-btn-primary" disabled={submitting}>
                    {submitting ? 'Submitting Proof...' : 'Submit Crypto Payment Proof'}
                  </button>
                </form>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {(() => {
                    const baseUsd = Number(selectedPkg.priceUsd || 0);
                    const feeUsd = Number((baseUsd * 0.011).toFixed(2));
                    const totalUsd = Number((baseUsd + feeUsd).toFixed(2));
                    const totalPhp = Number((totalUsd * settings.phpRate).toFixed(2));
                    return (
                      <div className="vx-qr-box">
                        <div className="vx-qr-frame">
                          <QRCodeSVG
                            value={`VAULTX-GCASH:${selectedPkg.slug}:${totalUsd}:${username}`}
                            size={140}
                          />
                        </div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--vx-gold)' }}>
                          Total Due: ₱{totalPhp.toLocaleString()} (${totalUsd.toFixed(2)})
                        </div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--vx-text-secondary)' }}>
                          Package: ${baseUsd.toFixed(2)} + 1.1% GCash Fee (${feeUsd.toFixed(2)})
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>
                          Payment gateway API is disabled for testing. Submit your GCash deposit
                          request for Admin approval to activate <strong>Day 1</strong>.
                        </div>
                      </div>
                    );
                  })()}

                  {modalError && (
                    <div className="vx-alert is-error" role="alert">
                      <span>{modalError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="vx-btn-primary"
                    disabled={submitting}
                    onClick={handlePurchase}
                  >
                    {submitting
                      ? 'Submitting Deposit...'
                      : 'Submit GCash Deposit (Requires Admin Approval)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
