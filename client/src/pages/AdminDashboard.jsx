import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BadgePercent,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import AdminPackageManager from './AdminPackageManager';
import SuperAdminDirectWithdrawCard from './SuperAdminDirectWithdrawCard';
import AdminDepositApprovals from './AdminDepositApprovals';
import AdminWithdrawalApprovals from './AdminWithdrawalApprovals';
import AdminReceivingMethods from './AdminReceivingMethods';
import AdminOverviewView from './AdminOverviewView';
import AdminMembersRoles from './AdminMembersRoles';
import AdminReferralAudit from './AdminReferralAudit';
import AdminDeveloperFees from './AdminDeveloperFees';
import AdminRegistrationOtps from './AdminRegistrationOtps';
import AdminLeadership from './AdminLeadership';
import AdminAutoSweepHistory from './AdminAutoSweepHistory';
import AdminPaymentGateway from './AdminPaymentGateway';
import AdminAuditorView from './AdminAuditorView';
import AdminJdpayAuditView from './AdminJdpayAuditView';
import '../components/DashboardLayout.css';

const ADMIN_NAV = [
  { id: 'overview', label: 'Operations Overview', icon: LayoutGrid, keywords: 'home stats metrics' },
  { id: 'approvals', label: 'Deposit Approvals', icon: ShieldCheck, keywords: 'crypto usdt txid receipt pending approve' },
  { id: 'receiving', label: 'Receiving Methods', icon: QrCode, keywords: 'gotyme gcash crypto wallet qr deposit' },
  { id: 'gateway', label: 'Payment Gateway', icon: ArrowLeftRight, keywords: 'ttpay autosweep gcash maya gotyme' },
  { id: 'packages', label: 'Package Manager', icon: Layers, keywords: 'crud add edit delete tiers rates settings' },
  { id: 'payouts', label: 'Payout Audit', icon: Wallet, keywords: 'withdrawals history' },
  { id: 'developer_fees', label: 'Developer 5% Fee', icon: BadgePercent, keywords: 'developer fee 5% paid unpaid proof master' },
];

const GOVERNANCE_NAV = [
  { id: 'members', label: 'Members & Roles', icon: Users, keywords: 'users accounts roles' },
  { id: 'otps', label: 'Registration OTPs', icon: KeyRound, keywords: 'otp verification code register email' },
  { id: 'leadership', label: 'Leadership Bonus', icon: Award, keywords: 'vip bronze silver gold diamond leadership split' },
  { id: 'referrals', label: 'Referral Audit', icon: ArrowLeftRight, keywords: 'bonuses levels commissions' },
  { id: 'auditor', label: 'Auditor', icon: ShieldCheck, keywords: 'audit user packages referrals sql hack anomaly' },
  { id: 'jdpay_audit', label: 'JDPay Balance Audit', icon: Wallet, keywords: 'jdpay audit balance deposits withdrawals vaultx reconcile', superOnly: true },
  { id: 'autosweep', label: 'Auto-Sweep History', icon: RefreshCw, keywords: 'ttpay sweep gcash transfer retry', superOnly: true },
  { id: 'system', label: 'System & Admins', icon: Crown, keywords: 'super admin config', superOnly: true },
];

const TAB_TITLES = {
  overview: 'Operations Overview',
  approvals: 'Deposit Approvals',
  receiving: 'Receiving Methods',
  gateway: 'Payment Gateway',
  packages: 'Package Manager',
  payouts: 'Payout Audit',
  developer_fees: 'Developer 5% Fee',
  members: 'Members & Roles',
  otps: 'Registration OTPs',
  leadership: 'Leadership Bonus',
  referrals: 'Referral Audit',
  auditor: 'Auditor',
  jdpay_audit: 'JDPay Balance Audit',
  autosweep: 'Auto-Sweep History',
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

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const handleLogout = () => {
    setProfileOpen(false);
    setLogoutConfirmOpen(true);
  };

  const confirmLogout = () => {
    localStorage.removeItem('vaultx_user');
    window.location.href = role === 'super_admin' ? '/master/login' : '/admin/login';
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
          ) : activeTab === 'receiving' ? (
            <AdminReceivingMethods />
          ) : activeTab === 'gateway' ? (
            <AdminPaymentGateway />
          ) : activeTab === 'payouts' ? (
            <AdminWithdrawalApprovals />
          ) : activeTab === 'developer_fees' ? (
            <AdminDeveloperFees role={role} adminUsername={currentUser?.username || 'admin'} />
          ) : activeTab === 'members' ? (
            <AdminMembersRoles currentRole={role} />
          ) : activeTab === 'otps' ? (
            <AdminRegistrationOtps />
          ) : activeTab === 'leadership' ? (
            <AdminLeadership adminUsername={currentUser?.username || 'admin'} />
          ) : activeTab === 'referrals' ? (
            <AdminReferralAudit />
          ) : activeTab === 'auditor' ? (
            <AdminAuditorView />
          ) : activeTab === 'jdpay_audit' && role === 'super_admin' ? (
            <AdminJdpayAuditView />
          ) : activeTab === 'autosweep' && role === 'super_admin' ? (
            <AdminAutoSweepHistory role={role} />
          ) : activeTab === 'system' && role === 'super_admin' ? (
            <div className="vx-ov-page">
              <section className="vx-ov-hero">
                <div>
                  <div className="vx-active-eyebrow">
                    <Crown size={13} /> Master Admin Node • master.vaultxph.vip
                  </div>
                  <h1>
                    Master Admin <span>Control</span>
                  </h1>
                  <p>
                    Exclusive governance console for the Developer / Super Admin. Regular admins are
                    blocked from this subdomain and cannot approve 5% developer fee payouts.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="vx-btn-primary"
                    style={{ width: 'auto', padding: '0 16px', height: 38 }}
                    onClick={() => handleSelectNav('developer_fees')}
                  >
                    <BadgePercent size={15} /> Review 5% Developer Fees
                  </button>
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ height: 38 }}
                    onClick={() => handleSelectNav('members')}
                  >
                    <Users size={15} /> Manage Admins &amp; Members
                  </button>
                </div>
              </section>
              <SuperAdminDirectWithdrawCard />
            </div>
          ) : (
            <AdminOverviewView
              role={role}
              adminUsername={currentUser?.username || 'admin'}
              onNavigateTab={handleSelectNav}
            />
          )}
        </main>
      </div>

      {logoutConfirmOpen && (
        <div className="vx-modal-backdrop" role="dialog" aria-modal="true" aria-label="Sign out confirmation">
          <div className="vx-modal-card" style={{ maxWidth: 400, gridTemplateColumns: '1fr', padding: 24 }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: 8 }}>
              Sign Out of Admin Console?
            </div>
            <p style={{ margin: '0 0 18px', fontSize: '0.84rem', color: 'var(--vx-text-muted)' }}>
              Are you sure you want to sign out?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="vx-btn-ghost"
                style={{ height: 38 }}
                onClick={() => setLogoutConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vx-btn-primary"
                style={{ width: 'auto', padding: '0 18px', height: 38 }}
                onClick={confirmLogout}
              >
                Yes, Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

