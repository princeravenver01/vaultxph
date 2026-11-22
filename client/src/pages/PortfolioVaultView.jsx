import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Lock,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import './PortfolioVaultView.css';

export default function PortfolioVaultView({ onNavigatePackages }) {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [vault, setVault] = useState({
    legacyBalanceUsd: 0,
    tradingRewardsUsd: 0,
    networkBonusUsd: 0,
    totalEarnedUsd: 0,
    verifiedAvailableUsd: 0,
    minWithdrawUsd: 5,
    packages: [],
  });

  const loadPortfolio = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/packages/portfolio?username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        const data = await res.json();
        setVault(data);
      }
    } catch (err) {
      console.error('Failed to load portfolio vault:', err);
    }
  }, [username]);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  return (
    <div className="vx-vault-page">
      {/* Vault Hero Header */}
      <section className="vx-vault-hero">
        <div>
          <div className="vx-active-eyebrow">
            <ShieldCheck size={13} /> Authoritative Ledger
          </div>
          <h1>
            Portfolio <span style={{ color: 'var(--vx-gold)' }}>Vault</span>
          </h1>
          <p>
            Real-time separation of locked package principal, authoritative trading accruals,
            network bonuses, and verified withdrawable earnings.
          </p>
        </div>

        <button
          type="button"
          className="vx-btn-primary"
          style={{ width: 'auto', padding: '0 18px', height: 40 }}
          onClick={onNavigatePackages}
        >
          Manage Packages <ArrowRight size={15} />
        </button>
      </section>

      {/* 4 Core Vault Cards */}
      <section className="vx-vault-grid" aria-label="Portfolio Vault Balances">
        {/* 1. Legacy Balance Record */}
        <article className="vx-vault-card">
          <div className="vx-vault-card-top">
            <span className="vx-vault-icon is-locked">
              <Lock size={16} />
            </span>
            <span className="vx-vault-tag is-locked">Not Withdrawable</span>
          </div>
          <div className="vx-vault-label">Legacy Balance Record</div>
          <div className="vx-vault-amount">${vault.legacyBalanceUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="vx-vault-desc">
            Contains active package principal locked for daily yield generation; not withdrawable.
          </div>
        </article>

        {/* 2. Trading Rewards */}
        <article className="vx-vault-card">
          <div className="vx-vault-card-top">
            <span className="vx-vault-icon">
              <TrendingUp size={16} />
            </span>
            <span className="vx-vault-tag is-gold">Accruals</span>
          </div>
          <div className="vx-vault-label">Trading Rewards</div>
          <div className="vx-vault-amount">${vault.tradingRewardsUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="vx-vault-desc">
            Authoritative trading accruals earned across all active and completed packages.
          </div>
        </article>

        {/* 3. Total Earned */}
        <article className="vx-vault-card">
          <div className="vx-vault-card-top">
            <span className="vx-vault-icon">
              <Award size={16} />
            </span>
            <span className="vx-vault-tag is-gold">Cumulative</span>
          </div>
          <div className="vx-vault-label">Total Earned</div>
          <div className="vx-vault-amount">${vault.totalEarnedUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="vx-vault-desc">
            Combined trading accruals (${vault.tradingRewardsUsd.toFixed(2)}) and network bonus
            credits (${vault.networkBonusUsd.toFixed(2)}).
          </div>
        </article>

        {/* 4. Verified Available Earnings */}
        <article className="vx-vault-card is-withdrawable">
          <div className="vx-vault-card-top">
            <span className="vx-vault-icon is-ready">
              <Wallet size={16} />
            </span>
            <span className="vx-vault-tag is-ready">Withdrawable</span>
          </div>
          <div className="vx-vault-label">Verified Available Earnings</div>
          <div className="vx-vault-amount">${vault.verifiedAvailableUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="vx-vault-desc">
            Verified withdrawable balance (Min. withdrawal: ${Number(vault.minWithdrawUsd).toFixed(2)}).
          </div>
        </article>
      </section>

      {/* Per-Package Vault Breakdown */}
      <section className="vx-vault-ledger" aria-label="Package Vault Breakdown">
        <div className="vx-ledger-head">
          <h2>Package Principal &amp; Accrual Breakdown</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--vx-text-muted)' }}>
            {vault.packages.length} {vault.packages.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {vault.packages.length === 0 ? (
          <div
            style={{
              padding: '18px 14px',
              borderRadius: 12,
              background: 'rgba(7, 11, 18, 0.45)',
              border: '1px dashed var(--vx-border-strong)',
              fontSize: '0.84rem',
              color: 'var(--vx-text-muted)',
            }}
          >
            Your Portfolio Vault has no package records yet. Activate a package to begin generating
            authoritative trading rewards.
          </div>
        ) : (
          <div className="vx-ledger-table">
            <div className="vx-ledger-row is-header">
              <span>Package</span>
              <span>Legacy Principal</span>
              <span>Trading Rewards</span>
              <span>Available</span>
              <span>300% Cap</span>
              <span>Status</span>
            </div>

            {vault.packages.map((pkg) => (
              <div key={pkg.uid} className="vx-ledger-row">
                <div>
                  <strong style={{ color: 'var(--vx-text-primary)' }}>{pkg.packageName}</strong>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>{pkg.uid}</div>
                </div>
                <span>${Number(pkg.amountUsd).toLocaleString()}</span>
                <strong style={{ color: 'var(--vx-gold)' }}>
                  ${Number(pkg.totalEarnedUsd).toFixed(2)}
                </strong>
                <strong style={{ color: 'var(--vx-success)' }}>
                  ${Number(pkg.availableProfitUsd).toFixed(2)}
                </strong>
                <span>${Number(pkg.maxEarningUsd).toLocaleString()}</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    color:
                      pkg.status === 'active'
                        ? 'var(--vx-success)'
                        : pkg.status === 'pending_approval'
                          ? 'var(--vx-warning)'
                          : 'var(--vx-blue)',
                  }}
                >
                  {pkg.status === 'active' && <CheckCircle2 size={13} />}
                  {pkg.status === 'active'
                    ? `Active (Day ${pkg.daysElapsed})`
                    : pkg.status === 'pending_approval'
                      ? 'Pending'
                      : 'Completed'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

