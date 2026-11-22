import React, { useState } from 'react';
import DashboardLayout from '../components/DashboardLayout';
import PackagesView from './PackagesView';
import PortfolioVaultView from './PortfolioVaultView';
import WithdrawalsView from './WithdrawalsView';
import TradingHubView from './TradingHubView';
import ReferralNetworkView from './ReferralNetworkView';
import LeadershipView from './LeadershipView';
import AchievementsView from './AchievementsView';
import NetworkTreeView from './NetworkTreeView';
import SettingsSecurityView from './SettingsSecurityView';
import OverviewView from './OverviewView';
import TransactionsView from './TransactionsView';

const TAB_TITLES = {
  overview: 'Overview',
  packages: 'VaultX Packages',
  portfolio: 'My Portfolio',
  trading: 'Trading Hub',
  referrals: 'Referral Network',
  tree: 'Network Tree',
  leadership: 'Leadership Journey',
  achievements: 'Achievements',
  transactions: 'Transactions',
  withdrawals: 'Withdrawals',
  security: 'Security & 2FA',
  support: 'Support Desk',
};

const VALID_TABS = Object.keys(TAB_TITLES);

function getInitialTab() {
  try {
    const hashTab = window.location.hash.replace(/^#/, '').toLowerCase();
    if (VALID_TABS.includes(hashTab)) return hashTab;
    const saved = localStorage.getItem('vaultx_user_tab');
    if (saved && VALID_TABS.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'packages';
}

export default function UserDashboard() {
  const [activeTab, setActiveTab] = useState(getInitialTab);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    try {
      localStorage.setItem('vaultx_user_tab', nextTab);
      window.history.replaceState(null, '', `#${nextTab}`);
    } catch {
      // ignore storage errors
    }
  };

  const isSettingsPage = activeTab === 'security';

  return (
    <DashboardLayout
      activeTab={activeTab}
      onTabChange={handleTabChange}
      pageTitle={TAB_TITLES[activeTab] || 'VaultX Packages'}
      hideSidebar={isSettingsPage}
      onBackToDashboard={() => handleTabChange('packages')}
    >
      {activeTab === 'overview' ? (
        <OverviewView onNavigateTab={handleTabChange} />
      ) : activeTab === 'packages' ? (
        <PackagesView onNavigateWithdrawals={() => handleTabChange('withdrawals')} />
      ) : activeTab === 'portfolio' ? (
        <PortfolioVaultView onNavigatePackages={() => handleTabChange('packages')} />
      ) : activeTab === 'trading' ? (
        <TradingHubView />
      ) : activeTab === 'referrals' ? (
        <ReferralNetworkView onNavigateWithdrawals={() => handleTabChange('withdrawals')} />
      ) : activeTab === 'tree' ? (
        <NetworkTreeView />
      ) : activeTab === 'leadership' ? (
        <LeadershipView />
      ) : activeTab === 'achievements' ? (
        <AchievementsView onNavigateTab={handleTabChange} />
      ) : activeTab === 'transactions' ? (
        <TransactionsView />
      ) : activeTab === 'withdrawals' ? (
        <WithdrawalsView
          onNavigatePackages={() => handleTabChange('packages')}
          onNavigateSecurity={() => handleTabChange('security')}
        />
      ) : activeTab === 'security' ? (
        <SettingsSecurityView />
      ) : (
        <div
          style={{
            padding: 28,
            borderRadius: 16,
            background: '#0e1522',
            border: '1px solid var(--vx-border-subtle)',
          }}
        >
          <h2 style={{ margin: '0 0 8px', fontSize: '1.2rem' }}>
            {TAB_TITLES[activeTab]} <span style={{ color: 'var(--vx-gold)' }}>(Coming Next)</span>
          </h2>
          <p style={{ margin: 0, color: 'var(--vx-text-muted)', fontSize: '0.88rem' }}>
            Switch back to{' '}
            <button
              type="button"
              className="vx-link-gold"
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              onClick={() => handleTabChange('packages')}
            >
              VaultX Packages
            </button>{' '}
            to view your active tiers.
          </p>
        </div>
      )}
    </DashboardLayout>
  );
}
