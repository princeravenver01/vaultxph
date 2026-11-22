import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import AdminPackageManager from './AdminPackageManager';
import AdminDepositApprovals from './AdminDepositApprovals';
import AdminWithdrawalApprovals from './AdminWithdrawalApprovals';
import '../components/DashboardLayout.css';

const ADMIN_NAV = [
  { id: 'overview', label: 'Operations Overview', icon: LayoutGrid, keywords: 'home stats metrics' },
  { id: 'approvals', label: 'Deposit Approvals', icon: ShieldCheck, keywords: 'crypto usdt txid receipt pending approve' },
  { id: 'packages', label: 'Package Manager', icon: Layers, keywords: 'crud add edit delete tiers rates settings' },
  { id: 'payouts', label: 'Payout Audit', icon: Wallet, keywords: 'withdrawals history' },
];

const GOVERNANCE_NAV = [
  { id: 'members', label: 'Members & Roles', icon: Users, keywords: 'users accounts roles' },
  { id: 'referrals', label: 'Referral Audit', icon: ArrowLeftRight, keywords: 'bonuses levels commissions' },
  { id: 'system', label: 'System & Admins', icon: Crown, keywords: 'super admin config', superOnly: true },
];

const TAB_TITLES = {
  overview: 'Operations Overview',
  approvals: 'Deposit Approvals',
  packages: 'Package Manager',
  payouts: 'Payout Audit',
  members: 'Members & Roles',
  referrals: 'Referral Audit',
  system: 'System & Admins',
};

export default function AdminDashboard({ role = 'admin' }) {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const hash = window.location.hash.replace(/^#/, '').toLowerCase();
      if (TAB_TITLES[hash]) return hash;
    } catch {
      // ignore
    }
    return 'overview';
  });

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('vaultx_admin_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const profileRef = useRef(null);
  const searchRef = useRef(null);

  const [ecosystem, setEcosystem] = useState({
    metrics: { totalMembers: 0, activePackagesCount: 0, totalVolumeUsd: 0, totalRewardsUsd: 0 },
  });

  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    fetch('/api/referrals/ecosystem')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setEcosystem(d);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const handleShortcut = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (collapsed) setCollapsed(false);
        setTimeout(() => searchRef.current?.focus(), 40);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleShortcut);
    };
  }, [collapsed]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vaultx_admin_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSelectNav = (id) => {
    setActiveTab(id);
    setMobileOpen(false);
    try {
      window.history.replaceState(null, '', `#${id}`);
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('vaultx_user');
    window.location.href = '/admin/login';
  };

  const q = searchQuery.trim().toLowerCase();
  const matches = (item) =>
    !q || item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q);

  const visibleAdminNav = ADMIN_NAV.filter(matches);
  const visibleGovNav = GOVERNANCE_NAV.filter(
    (item) => (!item.superOnly || role === 'super_admin') && matches(item)
  );

  const displayName = currentUser
    ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() ||
      `@${currentUser.username}`
    : role === 'super_admin'
      ? 'Super Admin'
      : 'VaultX Admin';

  const initials = currentUser
    ? `${(currentUser.firstName || 'A')[0]}${(currentUser.lastName || 'D')[0]}`.toUpperCase()
    : 'AD';

  return (
    <div className="vx-dash-shell">
      <div
        className={`vx-sidebar-backdrop ${mobileOpen ? 'is-open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* Admin Sidebar */}
      <aside
        className={`vx-sidebar ${collapsed ? 'is-collapsed' : ''} ${
          mobileOpen ? 'is-mobile-open' : ''
        }`}
        aria-label="Admin Navigation"
      >
        <div className="vx-sidebar-head">
          {!collapsed && (
            <a
              href={role === 'super_admin' ? '/super-admin' : '/admin'}
              aria-label="VaultX PH Admin"
              style={{ display: 'inline-flex', alignItems: 'center' }}
            >
              <img
                src="/vaultx.png"
                alt="VaultX PH"
                style={{ height: 64, width: 'auto', objectFit: 'contain', display: 'block', margin: '-12px 0' }}
              />
            </a>
          )}

          <button
            type="button"
            className="vx-collapse-btn"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>

          <button
            type="button"
            className="vx-mobile-close-btn"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={15} />
          </button>
        </div>

        {!collapsed && (
          <div className="vx-sidebar-search">
            <Search size={14} className="vx-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="vx-search-input"
              placeholder="Search console..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                className="vx-kbd-hint"
                style={{ cursor: 'pointer', border: 'none' }}
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            ) : (
              <span className="vx-kbd-hint">⌘K</span>
            )}
          </div>
        )}

        <nav className="vx-sidebar-nav">
          {visibleAdminNav.length > 0 && (
            <div>
              <div className="vx-nav-group-label">{collapsed ? '•••' : 'Operations'}</div>
              <div className="vx-nav-list">
                {visibleAdminNav.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`vx-nav-item ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSelectNav(item.id)}
                      title={collapsed ? item.label : undefined}
                    >
                      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} style={{ flexShrink: 0 }} />
                      {!collapsed && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {visibleGovNav.length > 0 && (
            <div>
              <div className="vx-nav-group-label">{collapsed ? '•••' : 'Governance'}</div>
              <div className="vx-nav-list">
                {visibleGovNav.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`vx-nav-item ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSelectNav(item.id)}
                      title={collapsed ? item.label : undefined}
                    >
                      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} style={{ flexShrink: 0 }} />
                      {!collapsed && <span>{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="vx-dash-center">
        <header className="vx-topbar">
          <div className="vx-topbar-left">
            <button
              type="button"
              className="vx-mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={17} />
            </button>

            <div className="vx-breadcrumb">
              <Shield size={15} color="var(--vx-gold)" />
              <span>{role === 'super_admin' ? 'Super Admin' : 'Admin Console'}</span>
              <span>/</span>
              <strong>{TAB_TITLES[activeTab] || 'Operations Overview'}</strong>
            </div>
          </div>

          <div className="vx-topbar-right">
            <span
              className="vx-feed-badge"
              style={{
                background: 'rgba(226, 193, 133, 0.14)',
                color: 'var(--vx-gold)',
                padding: '4px 10px',
              }}
            >
              {role === 'super_admin' ? 'SUPER ADMIN' : 'ADMIN'}
            </span>

            <button
              type="button"
              className="vx-icon-action"
              onClick={() => window.location.reload()}
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw size={15} />
            </button>

            <div className="vx-profile-wrap" ref={profileRef}>
              <button
                type="button"
                className="vx-profile-trigger"
                onClick={() => setProfileOpen((v) => !v)}
              >
                <span className="vx-avatar">{initials}</span>
                <span>{displayName}</span>
                <ChevronDown size={13} color="var(--vx-text-muted)" />
              </button>

              {profileOpen && (
                <div className="vx-profile-menu" role="menu">
                  <div className="vx-profile-menu-head">
                    <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{displayName}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--vx-gold)' }}>
                      @{currentUser?.username || 'admin'} •{' '}
                      {role === 'super_admin' ? 'Super Admin' : 'Admin'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="vx-profile-menu-item"
                    onClick={() => {
                      window.location.href = '/user';
                    }}
                  >
                    <LayoutGrid size={14} /> User Portal
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="vx-profile-menu-item is-danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="vx-dash-content">
          {activeTab === 'packages' ? (
            <AdminPackageManager />
          ) : activeTab === 'approvals' ? (
            <AdminDepositApprovals />
          ) : activeTab === 'payouts' ? (
            <AdminWithdrawalApprovals />
          ) : (
            <div className="vx-ov-page">
              <section className="vx-ov-hero">
                <div>
                  <div className="vx-active-eyebrow">
                    {role === 'super_admin' ? <Crown size={13} /> : <Shield size={13} />} VaultX
                    Operations Console
                  </div>
                  <h1>
                    {TAB_TITLES[activeTab]} <span>Control</span>
                  </h1>
                  <p>
                    Monitor platform volume, verify crypto deposits, and manage dynamic package tiers.
                  </p>
                </div>
              </section>

              <section className="vx-ov-kpis">
                <article className="vx-ov-kpi">
                  <div className="vx-ov-kpi-sub">Total Members</div>
                  <div className="vx-ov-kpi-val">
                    {ecosystem.metrics.totalMembers.toLocaleString()}
                  </div>
                </article>
                <article className="vx-ov-kpi">
                  <div className="vx-ov-kpi-sub">Active Packages</div>
                  <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-blue)' }}>
                    {ecosystem.metrics.activePackagesCount.toLocaleString()}
                  </div>
                </article>
                <article className="vx-ov-kpi">
                  <div className="vx-ov-kpi-sub">Platform Volume</div>
                  <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-gold)' }}>
                    ${ecosystem.metrics.totalVolumeUsd.toLocaleString()}
                  </div>
                </article>
                <article className="vx-ov-kpi">
                  <div className="vx-ov-kpi-sub">Rewards Distributed</div>
                  <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-success)' }}>
                    ${ecosystem.metrics.totalRewardsUsd.toFixed(2)}
                  </div>
                </article>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

