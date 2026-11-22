import React, { useMemo } from 'react';
import { Crown, LogOut, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import './RolePortal.css';

const ROLE_CONFIG = {
  user: {
    badge: 'Account Activation — User Portal',
    titlePrefix: 'Choose Your',
    titleGold: 'VaultX Package',
    subtitle: 'Compare VaultX activation packages, review their terms, and manage your account activation.',
    icon: UserCheck,
    cards: [
      { tier: 'STARTER', price: '$50', meta: 'USDT TRC20 or GoTyme InstaPay', rate: '0.50% daily rate', max: 'Max: $150' },
      { tier: 'BUILDER', price: '$100', meta: 'USDT TRC20 or GoTyme InstaPay', rate: '0.60% daily rate', max: 'Max: $300' },
      { tier: 'TRADER', price: '$250', meta: 'USDT TRC20 or GoTyme InstaPay', rate: '1.00% daily rate', max: 'Max: $750' },
      { tier: 'PRO', price: '$500', meta: 'USDT TRC20 or GoTyme InstaPay', rate: '1.10% daily rate', max: 'Max: $1,500' },
    ],
  },
  admin: {
    badge: 'Operations — Admin Portal',
    titlePrefix: 'VaultX',
    titleGold: 'Admin Console',
    subtitle: 'Review user registrations, verify payment deposits, and manage package activations.',
    icon: Shield,
    cards: [
      { tier: 'PENDING KYC / OTP', price: '12', meta: 'Accounts awaiting verification', rate: 'Action Required', max: 'Updated live' },
      { tier: 'DEPOSIT QUEUE', price: '8', meta: 'USDT TRC20 & GoTyme proofs', rate: 'Review Queue', max: 'SLA < 15 mins' },
      { tier: 'ACTIVE MEMBERS', price: '342', meta: 'Verified user accounts', rate: '+14 today', max: 'MySQL synced' },
      { tier: 'PAYOUT REQUESTS', price: '5', meta: 'Pending admin approval', rate: 'Ready for audit', max: 'Batch #104' },
    ],
  },
  super_admin: {
    badge: 'Root Governance — Super Admin',
    titlePrefix: 'VaultX',
    titleGold: 'Super Admin Control',
    subtitle: 'Full system oversight: Admin role permissions, package rates, MySQL health, and audit logs.',
    icon: Crown,
    cards: [
      { tier: 'ADMIN ACCOUNTS', price: '4', meta: 'Active platform moderators', rate: 'Manage Roles', max: 'RBAC Enabled' },
      { tier: 'TOTAL SYSTEM TVL', price: '$148,500', meta: 'Active package volume', rate: 'Healthy Reserve', max: 'All tiers' },
      { tier: 'PACKAGE TIERS', price: '8', meta: 'Starter to Imperial ($50–$10k)', rate: 'Configure Rates', max: '0.50%–1.50%' },
      { tier: 'SECURITY & LOGS', price: '100%', meta: 'API & MySQL operational', rate: 'Zero Alerts', max: 'Hostinger Ready' },
    ],
  },
};

export default function RolePortal({ role = 'user' }) {
  const cfg = ROLE_CONFIG[role] || ROLE_CONFIG.user;
  const Icon = cfg.icon;

  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('vaultx_user');
    window.location.href = '/login';
  };

  return (
    <main className="vx-portal-page">
      <div className="vx-portal-container">
        <header className="vx-portal-topbar">
          <a href="/" className="vx-brand" aria-label="VaultX PH">
            <img
              src="/vaultx.png"
              alt="VaultX PH"
              style={{ height: 48, width: 'auto', objectFit: 'contain', display: 'block', margin: '-8px 0' }}
            />
          </a>

          <nav className="vx-portal-nav" aria-label="Workspace Switcher">
            {currentUser && (
              <span
                className="vx-nav-pill"
                style={{ borderColor: 'rgba(52, 211, 153, 0.35)', color: '#34d399' }}
              >
                @{currentUser.username}
              </span>
            )}
            <a href="/" className="vx-nav-pill">
              Register
            </a>
            <a href="/login" className="vx-nav-pill">
              Login
            </a>
            <a href="/user" className={`vx-nav-pill ${role === 'user' ? 'is-active' : ''}`}>
              User
            </a>
            <a href="/admin" className={`vx-nav-pill ${role === 'admin' ? 'is-active' : ''}`}>
              Admin
            </a>
            <a
              href="/super-admin"
              className={`vx-nav-pill ${role === 'super_admin' ? 'is-active' : ''}`}
            >
              Super Admin
            </a>
            {currentUser && (
              <button
                type="button"
                className="vx-nav-pill"
                onClick={handleLogout}
                style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <LogOut size={13} /> Logout
              </button>
            )}
          </nav>
        </header>

        <section className="vx-portal-hero">
          <div className="vx-badge">
            <Icon size={13} /> {cfg.badge}
          </div>
          <h1>
            {cfg.titlePrefix} <span>{cfg.titleGold}</span>
          </h1>
          <p>{cfg.subtitle}</p>
        </section>

        <section className="vx-portal-grid">
          {cfg.cards.map((card) => (
            <article key={card.tier} className="vx-pkg-card">
              <div className="vx-pkg-tier">{card.tier}</div>
              <div className="vx-pkg-price">{card.price}</div>
              <div className="vx-pkg-meta">{card.meta}</div>
              <div className="vx-pkg-rate">{card.rate}</div>
              <div className="vx-pkg-meta">{card.max}</div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}

