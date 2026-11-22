import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Bell,
  CandlestickChart,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  GitFork,
  Globe,
  Headphones,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import './DashboardLayout.css';

const DASHBOARD_NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid, keywords: 'home summary stats' },
  { id: 'packages', label: 'VaultX Packages', icon: Layers, keywords: 'trial starter builder trader pro elite executive titan imperial buy crypto gcash' },
  { id: 'portfolio', label: 'My Portfolio', icon: Cpu, keywords: 'vault legacy balance trading rewards total earned' },
  { id: 'trading', label: 'Trading Hub', icon: CandlestickChart, keywords: 'forex crypto indices commodities chart order book' },
  { id: 'referrals', label: 'Referral Network', icon: Users, keywords: 'invite link qr organization team bonus level' },
  { id: 'tree', label: 'Network Tree', icon: GitFork, keywords: 'genealogy hierarchy downline members' },
  { id: 'leadership', label: 'Leadership', icon: Award, keywords: 'rank bronze silver gold platinum diamond crown gsv' },
  { id: 'achievements', label: 'Achievements', icon: Trophy, keywords: 'badges milestones journey unlocked' },
];

const SETTINGS_NAV = [
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, keywords: 'history deposits ledger' },
  { id: 'withdrawals', label: 'Withdrawals', icon: Wallet, keywords: 'payout cashout usdt gcash gotyme' },
  { id: 'support', label: 'Support Desk', icon: Headphones, keywords: 'help ticket contact concierge' },
];

const NOTIFICATIONS = [
  { icon: UserPlus, text: 'Account verified & activated.', time: 'Just now' },
  { icon: Sparkles, text: '9 VaultX Packages ready to activate.', time: '2 mins ago' },
  { icon: Wallet, text: 'USDT TRC20 & GCash API online.', time: '10 mins ago' },
];

const ACTIVITIES = [
  { text: 'Signed in to VaultX PH portal.', time: 'Just now' },
  { text: 'Email OTP verification completed.', time: '3 mins ago' },
  { text: 'Referral link generated for account.', time: '5 mins ago' },
];

export default function DashboardLayout({
  activeTab = 'overview',
  onTabChange,
  pageTitle = 'Overview',
  hideSidebar = false,
  onBackToDashboard,
  children,
}) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('vaultx_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const profileRef = useRef(null);
  const searchInputRef = useRef(null);

  const [rightRailOpen, setRightRailOpen] = useState(() => {
    try {
      const saved = localStorage.getItem('vaultx_notif_open');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const handleShortcut = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (collapsed) {
          setCollapsed(false);
        }
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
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
        localStorage.setItem('vaultx_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const toggleRightRail = (nextVal) => {
    setRightRailOpen((prev) => {
      const resolved = typeof nextVal === 'boolean' ? nextVal : !prev;
      try {
        localStorage.setItem('vaultx_notif_open', String(resolved));
      } catch {
        // ignore storage errors
      }
      return resolved;
    });
  };

  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const initials = useMemo(() => {
    if (!currentUser) return 'VX';
    const f = (currentUser.firstName || currentUser.username || 'V')[0];
    const l = (currentUser.lastName || 'X')[0];
    return `${f}${l}`.toUpperCase();
  }, [currentUser]);

  const displayName = currentUser
    ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() ||
      `@${currentUser.username}`
    : 'VaultX Member';

  const handleLogout = () => {
    localStorage.removeItem('vaultx_user');
    window.location.href = '/login';
  };

  const handleSelectNav = (id) => {
    if (onTabChange) onTabChange(id);
    setMobileOpen(false);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesQuery = (item) =>
    !normalizedQuery ||
    item.label.toLowerCase().includes(normalizedQuery) ||
    item.keywords.toLowerCase().includes(normalizedQuery);

  const filteredDashboardNav = DASHBOARD_NAV.filter(matchesQuery);
  const filteredSettingsNav = SETTINGS_NAV.filter(matchesQuery);
  const firstMatch = filteredDashboardNav[0] || filteredSettingsNav[0];

  return (
    <div className="vx-dash-shell">
      {!hideSidebar && (
        <>
          <div
            className={`vx-sidebar-backdrop ${mobileOpen ? 'is-open' : ''}`}
            onClick={() => setMobileOpen(false)}
          />

          {/* Left Sidebar (Logo Top + Smooth Collapse) */}
          <aside
            className={`vx-sidebar ${collapsed ? 'is-collapsed' : ''} ${
              mobileOpen ? 'is-mobile-open' : ''
            }`}
            aria-label="User Navigation"
          >
            <div className="vx-sidebar-head">
              {!collapsed && (
                <a
                  href="/user"
                  aria-label="VaultX PH Home"
                  style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                  <img
                    src="/vaultx.png"
                    alt="VaultX PH"
                    style={{
                      height: 64,
                      width: 'auto',
                      objectFit: 'contain',
                      display: 'block',
                      margin: '-12px 0',
                    }}
                  />
                </a>
              )}

              <button
                type="button"
                className="vx-collapse-btn"
                onClick={toggleCollapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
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
                  ref={searchInputRef}
                  type="text"
                  className="vx-search-input"
                  placeholder="Search..."
                  aria-label="Search sidebar"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && firstMatch) {
                      handleSelectNav(firstMatch.id);
                    }
                  }}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    className="vx-kbd-hint"
                    style={{ cursor: 'pointer', border: 'none' }}
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                  >
                    ×
                  </button>
                ) : (
                  <span className="vx-kbd-hint">⌘K</span>
                )}
              </div>
            )}

            <nav className="vx-sidebar-nav">
              {filteredDashboardNav.length > 0 && (
                <div>
                  <div className="vx-nav-group-label">{collapsed ? '•••' : 'Dashboards'}</div>
                  <div className="vx-nav-list">
                    {filteredDashboardNav.map((item) => {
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
                          <Icon
                            size={16}
                            strokeWidth={isActive ? 2.2 : 1.8}
                            style={{ flexShrink: 0 }}
                          />
                          {!collapsed && <span>{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredSettingsNav.length > 0 && (
                <div>
                  <div className="vx-nav-group-label">{collapsed ? '•••' : 'Settings'}</div>
                  <div className="vx-nav-list">
                    {filteredSettingsNav.map((item) => {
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
                          <Icon
                            size={16}
                            strokeWidth={isActive ? 2.2 : 1.8}
                            style={{ flexShrink: 0 }}
                          />
                          {!collapsed && <span>{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!collapsed &&
                filteredDashboardNav.length === 0 &&
                filteredSettingsNav.length === 0 && (
                  <div
                    style={{
                      padding: '12px 10px',
                      fontSize: '0.78rem',
                      color: 'var(--vx-text-muted)',
                    }}
                  >
                    No matching pages for &ldquo;{searchQuery}&rdquo;
                  </div>
                )}
            </nav>
          </aside>
        </>
      )}

      {/* Center Header + Main Canvas */}
      <div className="vx-dash-center">
        <header className="vx-topbar">
          <div className="vx-topbar-left">
            {hideSidebar ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img
                  src="/vaultx.png"
                  alt="VaultX PH"
                  style={{ height: 48, width: 'auto', objectFit: 'contain', display: 'block' }}
                />
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ height: 32, padding: '0 12px', fontSize: '0.76rem' }}
                  onClick={onBackToDashboard || (() => handleSelectNav('packages'))}
                >
                  <ArrowLeft size={14} /> Back to Dashboard
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="vx-mobile-menu-btn"
                  onClick={() => setMobileOpen(true)}
                  aria-label="Open navigation"
                >
                  <Menu size={17} />
                </button>

                <div className="vx-breadcrumb">
                  <Layers size={15} />
                  <Star size={14} />
                  <span>Dashboards</span>
                  <span>/</span>
                  <strong>{pageTitle}</strong>
                </div>
              </>
            )}
          </div>

          <div className="vx-topbar-right">
            <button
              type="button"
              className="vx-icon-action"
              onClick={() => window.location.reload()}
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              className={`vx-icon-action ${rightRailOpen ? 'is-active' : ''}`}
              onClick={() => toggleRightRail()}
              title={rightRailOpen ? 'Hide Notifications Panel' : 'Show Notifications Panel'}
              aria-label="Toggle Notifications Panel"
            >
              <Bell size={15} />
              <span className="vx-notif-dot" />
            </button>
            <button type="button" className="vx-icon-action" title="Network Online" aria-label="Network Status">
              <Globe size={15} />
            </button>

            {/* Profile Trigger & Account Menu */}
            <div className="vx-profile-wrap" ref={profileRef}>
              <button
                type="button"
                className="vx-profile-trigger"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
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
                      @{currentUser?.username || 'member'} • Active
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="vx-profile-menu-item"
                    onClick={() => {
                      handleSelectNav('security');
                      setProfileOpen(false);
                    }}
                  >
                    <Settings size={14} /> Settings &amp; Security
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

        <main className="vx-dash-content">{children}</main>
      </div>

      {/* Right Activity Rail (Sticky + Smooth Collapsible) */}
      {!hideSidebar && (
        <aside
          className={`vx-right-rail ${rightRailOpen ? 'is-open' : 'is-collapsed'}`}
          aria-label="Activity Feed"
          aria-hidden={!rightRailOpen}
        >
        <div className="vx-rail-inner">
          <div className="vx-rail-header">
            <h3 className="vx-rail-title" style={{ margin: 0 }}>
              Notifications
            </h3>
            <button
              type="button"
              className="vx-icon-action"
              style={{ width: 26, height: 26 }}
              onClick={() => toggleRightRail(false)}
              title="Collapse panel"
              aria-label="Collapse notifications panel"
            >
              <X size={14} />
            </button>
          </div>
          <div>
            <div className="vx-rail-list">
              {NOTIFICATIONS.map((n) => {
                const Icon = n.icon;
                return (
                  <div key={n.text} className="vx-rail-item">
                    <span className="vx-rail-icon">
                      <Icon size={14} />
                    </span>
                    <div>
                      <div className="vx-rail-text">{n.text}</div>
                      <div className="vx-rail-time">{n.time}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="vx-rail-title">Activities</h3>
            <div className="vx-rail-list">
              {ACTIVITIES.map((a) => (
                <div key={a.text} className="vx-rail-item">
                  <span className="vx-avatar" style={{ width: 24, height: 24, fontSize: '0.62rem' }}>
                    {initials}
                  </span>
                  <div>
                    <div className="vx-rail-text">{a.text}</div>
                    <div className="vx-rail-time">{a.time}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="vx-rail-title">Support &amp; Managers</h3>
            <div className="vx-rail-list" style={{ gap: 6 }}>
              <div className="vx-contact-pill">
                <span>Account Desk</span>
                <span>•</span>
              </div>
              <div className="vx-contact-pill is-highlighted">
                <span>VaultX Concierge</span>
                <span>Live</span>
              </div>
              <div className="vx-contact-pill">
                <span>Payout Verification</span>
                <span>•</span>
              </div>
            </div>
          </div>
        </div>
        </aside>
      )}
    </div>
  );
}
