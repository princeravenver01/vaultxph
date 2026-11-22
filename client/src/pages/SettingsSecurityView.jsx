import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Bell,
  CheckCircle2,
  DollarSign,
  Eye,
  KeyRound,
  Lock,
  MailCheck,
  Plus,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import './SettingsSecurityView.css';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'apikeys', label: 'API Keys', icon: KeyRound },
  { id: 'withdrawals', label: 'Withdrawals', icon: DollarSign },
  { id: 'alerts', label: 'Alerts', icon: Bell },
];

export default function SettingsSecurityView() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const username = currentUser?.username || 'user';
  const storageKey = `vaultx_settings_${username}`;

  const [tab, setTab] = useState('profile');
  const [toast, setToast] = useState('');
  const [rankName, setRankName] = useState('Bronze Leader (In Progress)');
  const [journeyPct, setJourneyPct] = useState(0);
  const [badges, setBadges] = useState([]);

  // Profile editing + Email OTP state
  const [profileForm, setProfileForm] = useState(() => ({
    fullName: currentUser
      ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.username
      : 'VaultX Member',
    email: currentUser?.email || '',
  }));
  const [profileOtpStep, setProfileOtpStep] = useState(false);
  const [profileOtp, setProfileOtp] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);

  // Google Authenticator 2FA state
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(currentUser?.twoFactorEnabled));
  const [twoFaSetup, setTwoFaSetup] = useState(null); // { secret, otpauthUrl }
  const [twoFaDisableMode, setTwoFaDisableMode] = useState(false);
  const [twoFaToken, setTwoFaToken] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  // Backend Exchange API Keys state
  const [apiKeys, setApiKeys] = useState([]);

  // Backend Payout Accounts (USDT TRC20 & GCash) + Email OTP state
  const [payoutForm, setPayoutForm] = useState({
    usdtWallet: '',
    gcashNumber: '',
    gcashName: '',
  });
  const [payoutOtpStep, setPayoutOtpStep] = useState(false);
  const [payoutOtp, setPayoutOtp] = useState('');
  const [payoutSaving, setPayoutSaving] = useState(false);

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      twoFactor: false,
      antiPhishingCode: '',
      ipWhitelist: false,
      loginNotifications: true,
      alerts: {
        activations: true,
        dailyYield: true,
        referrals: true,
        security: true,
      },
    };
  });

  const [phishingInput, setPhishingInput] = useState(settings.antiPhishingCode || '');
  const [editingPhishing, setEditingPhishing] = useState(false);

  const [newKey, setNewKey] = useState({
    exchange: 'Binance',
    label: '',
    apiKey: '',
    apiSecret: '',
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings, storageKey]);

  useEffect(() => {
    Promise.all([
      fetch(`/api/referrals/leadership?username=${encodeURIComponent(username)}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/referrals/achievements?username=${encodeURIComponent(username)}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/auth/2fa/status?username=${encodeURIComponent(username)}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/auth/api-keys?username=${encodeURIComponent(username)}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/auth/payout-accounts?username=${encodeURIComponent(username)}`).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([lead, ach, tfa, keysRes, acctRes]) => {
        if (lead?.currentRankName) setRankName(lead.currentRankName);
        if (ach) {
          setJourneyPct(ach.journeyPct || 0);
          setBadges((ach.journeySteps || []).filter((s) => s.unlocked).map((s) => s.badge));
        }
        if (tfa && typeof tfa.enabled === 'boolean') {
          setTwoFactorEnabled(tfa.enabled);
        }
        if (keysRes?.items) {
          setApiKeys(keysRes.items);
        }
        if (acctRes?.accounts) {
          setPayoutForm({
            usdtWallet: acctRes.accounts.usdtWallet || '',
            gcashNumber: acctRes.accounts.gcashNumber || '',
            gcashName: acctRes.accounts.gcashName || '',
          });
        }
      })
      .catch(() => {});
  }, [username]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3800);
  };

  const requestEmailOtp = async (purpose) => {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, purpose }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Unable to send verification OTP.');
    }
    return data;
  };

  const handleRequestProfileOtp = async (e) => {
    e.preventDefault();
    if (!profileForm.fullName.trim() || !profileForm.email.trim()) {
      showToast('Full Name and Email Address are required.');
      return;
    }
    setProfileSaving(true);
    try {
      const data = await requestEmailOtp('Profile Update');
      setProfileOtpStep(true);
      showToast(data.message || 'Verification OTP sent to your email.');
    } catch (err) {
      showToast(err.message);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleConfirmProfileUpdate = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          fullName: profileForm.fullName.trim(),
          email: profileForm.email.trim(),
          otp: profileOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to update profile.');
        return;
      }
      localStorage.setItem('vaultx_user', JSON.stringify(data.user));
      setCurrentUser(data.user);
      setProfileOtpStep(false);
      setProfileOtp('');
      showToast('Profile updated successfully.');
    } catch {
      showToast('Network error while updating profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleToggle2FA = async () => {
    if (twoFactorEnabled) {
      setTwoFaDisableMode((v) => !v);
      setTwoFaSetup(null);
      setTwoFaToken('');
      return;
    }
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/auth/2fa/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to initialize Google Authenticator.');
        return;
      }
      setTwoFaSetup(data);
      setTwoFaToken('');
    } catch {
      showToast('Network error initializing 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/auth/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, token: twoFaToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Invalid Google Authenticator code.');
        return;
      }
      setTwoFactorEnabled(true);
      setTwoFaSetup(null);
      setTwoFaToken('');
      if (currentUser) {
        const updated = { ...currentUser, twoFactorEnabled: true };
        localStorage.setItem('vaultx_user', JSON.stringify(updated));
        setCurrentUser(updated);
      }
      showToast('Google Authenticator 2FA enabled.');
    } catch {
      showToast('Network error verifying 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    try {
      const res = await fetch('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, token: twoFaToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Invalid Google Authenticator code.');
        return;
      }
      setTwoFactorEnabled(false);
      setTwoFaDisableMode(false);
      setTwoFaToken('');
      if (currentUser) {
        const updated = { ...currentUser, twoFactorEnabled: false };
        localStorage.setItem('vaultx_user', JSON.stringify(updated));
        setCurrentUser(updated);
      }
      showToast('Google Authenticator 2FA disabled.');
    } catch {
      showToast('Network error disabling 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const toggleSetting = (key) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
    showToast('Security preference updated.');
  };

  const handleSavePhishing = () => {
    setSettings((prev) => ({ ...prev, antiPhishingCode: phishingInput.trim() }));
    setEditingPhishing(false);
    showToast('Anti-Phishing Code saved.');
  };

  const handleAddApiKey = async (e) => {
    e.preventDefault();
    if (!newKey.label.trim() || !newKey.apiKey.trim() || !newKey.apiSecret.trim()) {
      showToast('Please fill in Label, API Key, and API Secret.');
      return;
    }
    try {
      const res = await fetch('/api/auth/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, ...newKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to save API key.');
        return;
      }
      setApiKeys((prev) => [data.item, ...prev]);
      setNewKey({ exchange: 'Binance', label: '', apiKey: '', apiSecret: '' });
      showToast('Exchange API key saved securely.');
    } catch {
      showToast('Network error while saving API key.');
    }
  };

  const handleRemoveApiKey = async (id) => {
    try {
      const res = await fetch(`/api/auth/api-keys/${id}?username=${encodeURIComponent(username)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast('Unable to remove API key.');
        return;
      }
      setApiKeys((prev) => prev.filter((k) => k.id !== id));
      showToast('API key removed.');
    } catch {
      showToast('Network error while removing API key.');
    }
  };

  const handleRequestPayoutOtp = async (e) => {
    e.preventDefault();
    if (!payoutForm.usdtWallet.trim() && !payoutForm.gcashNumber.trim()) {
      showToast('Enter at least one receiving account (USDT TRC20 or GCash).');
      return;
    }
    setPayoutSaving(true);
    try {
      const data = await requestEmailOtp('Payout Account Update');
      setPayoutOtpStep(true);
      showToast(data.message || 'Email OTP sent to authorize receiving account update.');
    } catch (err) {
      showToast(err.message);
    } finally {
      setPayoutSaving(false);
    }
  };

  const handleConfirmPayoutSave = async (e) => {
    e.preventDefault();
    setPayoutSaving(true);
    try {
      const res = await fetch('/api/auth/payout-accounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          usdtWallet: payoutForm.usdtWallet.trim(),
          gcashNumber: payoutForm.gcashNumber.trim(),
          gcashName: payoutForm.gcashName.trim(),
          otp: payoutOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to save receiving accounts.');
        return;
      }
      if (data.accounts) setPayoutForm(data.accounts);
      setPayoutOtpStep(false);
      setPayoutOtp('');
      showToast('Receiving accounts updated successfully.');
    } catch {
      showToast('Network error while saving receiving accounts.');
    } finally {
      setPayoutSaving(false);
    }
  };

  const initials = currentUser
    ? `${(currentUser.firstName || currentUser.username || 'V')[0]}${(currentUser.lastName || 'X')[0]}`.toUpperCase()
    : 'VX';
  const fullName = currentUser
    ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.username
    : 'VaultX Member';

  const securityScore =
    1 +
    (twoFactorEnabled ? 1 : 0) +
    (settings.antiPhishingCode ? 1 : 0) +
    (settings.ipWhitelist ? 1 : 0) +
    (settings.loginNotifications ? 1 : 0);

  return (
    <div className="vx-settings-page">
      {toast && (
        <div className="vx-alert is-info" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{toast}</span>
        </div>
      )}

      {/* Hero Header */}
      <section className="vx-settings-hero">
        <div>
          <h1>
            Account <span>Settings</span>
          </h1>
          <p>Manage your profile, security, API connections, and withdrawal preferences.</p>
        </div>
        <span className="vx-ach-stat-pill">
          Security Score: <strong>{securityScore}/5</strong>
        </span>
      </section>

      {/* Sleek Pill Tabs */}
      <div className="vx-settings-tabs" role="tablist" aria-label="Account Settings Sections">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`vx-settings-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. Profile Tab */}
      {tab === 'profile' && (
        <section className="vx-settings-card" aria-label="Profile Settings">
          <div className="vx-profile-banner">
            <div className="vx-profile-avatar-lg">{initials}</div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{fullName}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--vx-text-muted)', marginBottom: 8 }}>
                {currentUser?.email || 'member@vaultxph.com'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span className="vx-feed-badge">Active Member</span>
                <span className="vx-ref-id-pill" style={{ color: 'var(--vx-gold)', borderColor: 'rgba(226,193,133,0.35)', background: 'rgba(226,193,133,0.1)' }}>
                  {currentUser?.referralCode || 'VX-MEMBER'}
                </span>
                <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
                  Journey: <strong style={{ color: 'var(--vx-gold)' }}>{journeyPct}%</strong>
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="vx-growth-col-title">Journey Badges</div>
            <div className="vx-badge-strip">
              {badges.length === 0 ? (
                <span style={{ fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                  No badges earned yet.
                </span>
              ) : (
                badges.map((b) => (
                  <span key={b} className="vx-mini-badge-pill">
                    ✓ {b}
                  </span>
                ))
              )}
            </div>
          </div>

          <form onSubmit={profileOtpStep ? handleConfirmProfileUpdate : handleRequestProfileOtp} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="vx-grid-2">
              <div className="vx-field">
                <label className="vx-label" htmlFor="profileFullName">Full Name</label>
                <input
                  id="profileFullName"
                  type="text"
                  className="vx-input no-icon"
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                  required
                />
              </div>
              <div className="vx-field">
                <label className="vx-label" htmlFor="profileEmail">Email Address</label>
                <input
                  id="profileEmail"
                  type="email"
                  className="vx-input no-icon"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </div>
              <div className="vx-field">
                <span className="vx-label">Member ID</span>
                <input
                  type="text"
                  className="vx-input no-icon"
                  value={currentUser?.referralCode || 'N/A'}
                  readOnly
                />
              </div>
              <div className="vx-field">
                <span className="vx-label">Leadership Rank</span>
                <input type="text" className="vx-input no-icon" value={rankName} readOnly />
              </div>
            </div>

            {profileOtpStep && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'rgba(226,193,133,0.06)',
                  border: '1px solid rgba(226,193,133,0.28)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                <MailCheck size={16} style={{ color: 'var(--vx-gold)' }} />
                <div style={{ flex: '1 1 220px', fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                  Enter the 6-digit Email OTP sent to your email address to confirm profile changes.
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="vx-input no-icon"
                  style={{ width: 140, height: 36, fontFamily: 'ui-monospace, monospace' }}
                  placeholder="6-digit OTP"
                  value={profileOtp}
                  onChange={(e) => setProfileOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="submit"
                className="vx-btn-primary"
                style={{ width: 'auto', padding: '0 18px', height: 40 }}
                disabled={profileSaving}
              >
                {profileSaving
                  ? 'Processing...'
                  : profileOtpStep
                    ? 'Verify OTP & Save Profile'
                    : 'Save Profile Changes (Requires Email OTP)'}
              </button>
              {profileOtpStep && (
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ height: 40 }}
                  onClick={() => {
                    setProfileOtpStep(false);
                    setProfileOtp('');
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* 2. Security Tab */}
      {tab === 'security' && (
        <section className="vx-settings-card" aria-label="Security Settings">
          <div className="vx-active-eyebrow">
            <ShieldCheck size={14} /> Security Settings
          </div>

          <div className="vx-setting-row">
            <div className="vx-setting-left">
              <span className="vx-ref-kpi-icon">
                <Smartphone size={16} />
              </span>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                  Two-Factor Authentication (Google Authenticator)
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                  {twoFactorEnabled
                    ? 'Active — protected by Google Authenticator TOTP'
                    : 'Scan QR code with Google Authenticator app to enable 2FA'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={twoFactorEnabled}
              className={`vx-switch ${twoFactorEnabled ? 'is-on' : ''}`}
              onClick={handleToggle2FA}
              disabled={twoFaBusy}
            >
              <span className="vx-switch-knob" />
            </button>
          </div>

          {twoFaSetup && !twoFactorEnabled && (
            <form
              onSubmit={handleVerify2FA}
              style={{
                padding: 16,
                borderRadius: 14,
                background: '#0b1220',
                border: '1px solid rgba(226,193,133,0.3)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 18,
                alignItems: 'center',
              }}
            >
              <div style={{ background: '#ffffff', padding: 10, borderRadius: 10 }}>
                <QRCodeSVG value={twoFaSetup.otpauthUrl} size={136} />
              </div>
              <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--vx-gold)' }}>
                  Scan with Google Authenticator
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                  Manual Secret Key:{' '}
                  <code style={{ color: '#fff', fontWeight: 700 }}>{twoFaSetup.secret}</code>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="vx-input no-icon"
                    style={{ width: 150, height: 38, fontFamily: 'ui-monospace, monospace' }}
                    placeholder="6-digit code"
                    value={twoFaToken}
                    onChange={(e) => setTwoFaToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />
                  <button
                    type="submit"
                    className="vx-btn-primary"
                    style={{ width: 'auto', padding: '0 16px', height: 38 }}
                    disabled={twoFaBusy}
                  >
                    {twoFaBusy ? 'Verifying...' : 'Verify & Enable'}
                  </button>
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ height: 38 }}
                    onClick={() => setTwoFaSetup(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}

          {twoFaDisableMode && twoFactorEnabled && (
            <form
              onSubmit={handleDisable2FA}
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'rgba(248,113,113,0.08)',
                border: '1px solid rgba(248,113,113,0.28)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '0.78rem', color: 'var(--vx-text-muted)', flex: '1 1 200px' }}>
                Enter your current 6-digit Google Authenticator code to disable 2FA:
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                className="vx-input no-icon"
                style={{ width: 140, height: 36, fontFamily: 'ui-monospace, monospace' }}
                placeholder="6-digit code"
                value={twoFaToken}
                onChange={(e) => setTwoFaToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
              <button type="submit" className="vx-btn-primary" style={{ width: 'auto', padding: '0 14px', height: 36 }} disabled={twoFaBusy}>
                Disable 2FA
              </button>
              <button type="button" className="vx-btn-ghost" style={{ height: 36 }} onClick={() => setTwoFaDisableMode(false)}>
                Cancel
              </button>
            </form>
          )}

          <div className="vx-setting-row">
            <div className="vx-setting-left">
              <span className="vx-ref-kpi-icon">
                <Lock size={16} />
              </span>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>Anti-Phishing Code</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                  {settings.antiPhishingCode
                    ? `Active code: ${settings.antiPhishingCode}`
                    : 'Set a unique code that appears in all official VAULTX emails'}
                </div>
              </div>
            </div>

            {editingPhishing ? (
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="vx-input no-icon"
                  style={{ height: 34, width: 140, fontSize: '0.78rem' }}
                  placeholder="e.g. VX-SAFE-88"
                  value={phishingInput}
                  onChange={(e) => setPhishingInput(e.target.value)}
                />
                <button
                  type="button"
                  className="vx-btn-primary"
                  style={{ height: 34, width: 'auto', padding: '0 12px', fontSize: '0.76rem' }}
                  onClick={handleSavePhishing}
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="vx-btn-ghost"
                style={{ height: 34, fontSize: '0.78rem' }}
                onClick={() => setEditingPhishing(true)}
              >
                {settings.antiPhishingCode ? 'Update Code' : 'Set Code'}
              </button>
            )}
          </div>

          <div className="vx-setting-row">
            <div className="vx-setting-left">
              <span className="vx-ref-kpi-icon">
                <Shield size={16} />
              </span>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>IP Whitelist</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                  Restrict account access and API calls to specific IP addresses
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.ipWhitelist}
              className={`vx-switch ${settings.ipWhitelist ? 'is-on' : ''}`}
              onClick={() => toggleSetting('ipWhitelist')}
            >
              <span className="vx-switch-knob" />
            </button>
          </div>

          <div className="vx-setting-row">
            <div className="vx-setting-left">
              <span className="vx-ref-kpi-icon">
                <Eye size={16} />
              </span>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>Login Notifications</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                  Get notified immediately whenever a new device logs into your account
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.loginNotifications}
              className={`vx-switch ${settings.loginNotifications ? 'is-on' : ''}`}
              onClick={() => toggleSetting('loginNotifications')}
            >
              <span className="vx-switch-knob" />
            </button>
          </div>
        </section>
      )}

      {/* 3. API Keys Tab */}
      {tab === 'apikeys' && (
        <section className="vx-settings-card" aria-label="Exchange API Keys">
          <div>
            <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
              <KeyRound size={14} /> Exchange API Keys
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
              Connect your exchange accounts. All keys are encrypted with AES-256 before storage.
            </p>
          </div>

          {apiKeys.length === 0 ? (
            <div
              style={{
                padding: '18px 14px',
                borderRadius: 12,
                textAlign: 'center',
                border: '1px dashed var(--vx-border-strong)',
                color: 'var(--vx-text-muted)',
                fontSize: '0.82rem',
              }}
            >
              No API keys configured yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {apiKeys.map((k) => (
                <div key={k.id} className="vx-setting-row">
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      {k.exchange} — <span style={{ color: 'var(--vx-gold)' }}>{k.label}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.73rem',
                        color: 'var(--vx-text-muted)',
                        fontFamily: 'ui-monospace, monospace',
                      }}
                    >
                      {k.apiKeyMasked || k.maskedKey}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="vx-icon-action"
                    onClick={() => handleRemoveApiKey(k.id)}
                    aria-label="Remove API key"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddApiKey} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="vx-growth-col-title" style={{ marginBottom: 0 }}>
              Add New Key
            </div>
            <div className="vx-grid-2">
              <select
                className="vx-wd-select"
                style={{ height: 39 }}
                value={newKey.exchange}
                onChange={(e) => setNewKey((p) => ({ ...p, exchange: e.target.value }))}
              >
                <option value="Binance">Binance</option>
                <option value="Bybit">Bybit</option>
                <option value="OKX">OKX</option>
                <option value="Bitget">Bitget</option>
              </select>
              <input
                type="text"
                className="vx-input no-icon"
                placeholder="Label (e.g. Main Account)"
                value={newKey.label}
                onChange={(e) => setNewKey((p) => ({ ...p, label: e.target.value }))}
              />
              <input
                type="text"
                className="vx-input no-icon"
                placeholder="API Key"
                value={newKey.apiKey}
                onChange={(e) => setNewKey((p) => ({ ...p, apiKey: e.target.value }))}
              />
              <input
                type="password"
                className="vx-input no-icon"
                placeholder="API Secret"
                value={newKey.apiSecret}
                onChange={(e) => setNewKey((p) => ({ ...p, apiSecret: e.target.value }))}
              />
            </div>
            <button
              type="submit"
              className="vx-btn-primary"
              style={{ width: 'auto', alignSelf: 'flex-start', padding: '0 16px', height: 38 }}
            >
              <Plus size={15} /> Add API Key
            </button>
          </form>
        </section>
      )}

      {/* 4. Withdrawals Tab */}
      {tab === 'withdrawals' && (
        <section className="vx-settings-card" aria-label="Withdrawal Settings">
          <div className="vx-payout-head">
            <div>
              <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
                <DollarSign size={14} /> Receiving Payout Accounts
              </div>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                Configure your verified USDT (TRC20) and GCash channels for withdrawals.
              </p>
            </div>
            <span className="vx-otp-shield-pill">
              <ShieldCheck size={13} /> Email OTP Protected
            </span>
          </div>

          <form
            onSubmit={payoutOtpStep ? handleConfirmPayoutSave : handleRequestPayoutOtp}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div className="vx-payout-channels">
              {/* Channel 1: USDT (TRC20) */}
              <div className={`vx-channel-card ${payoutForm.usdtWallet.trim() ? 'is-configured' : ''}`}>
                <div className="vx-channel-top">
                  <div className="vx-channel-brand">
                    <span className="vx-channel-badge is-usdt">TRC20</span>
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>USDT Crypto Vault</div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--vx-text-muted)' }}>
                        TRON Network Only
                      </div>
                    </div>
                  </div>
                  <span className={`vx-status-pill ${payoutForm.usdtWallet.trim() ? 'is-ready' : 'is-empty'}`}>
                    {payoutForm.usdtWallet.trim() ? 'Configured ✓' : 'Not Set'}
                  </span>
                </div>

                <div className="vx-field" style={{ marginBottom: 0 }}>
                  <label className="vx-label" htmlFor="usdtWallet">
                    USDT (TRC20) Wallet Address
                  </label>
                  <input
                    id="usdtWallet"
                    type="text"
                    className="vx-input no-icon"
                    style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.8rem' }}
                    placeholder="T... (34-character TRC20 address)"
                    value={payoutForm.usdtWallet}
                    onChange={(e) => setPayoutForm((p) => ({ ...p, usdtWallet: e.target.value }))}
                  />
                  <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    Verify carefully — TRON network transfers are irreversible.
                  </span>
                </div>
              </div>

              {/* Channel 2: GCash */}
              <div className={`vx-channel-card ${payoutForm.gcashNumber.trim() ? 'is-configured' : ''}`}>
                <div className="vx-channel-top">
                  <div className="vx-channel-brand">
                    <span className="vx-channel-badge is-gcash">GCASH</span>
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>GCash Express</div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--vx-text-muted)' }}>
                        Philippine Mobile Wallet
                      </div>
                    </div>
                  </div>
                  <span className={`vx-status-pill ${payoutForm.gcashNumber.trim() ? 'is-ready' : 'is-empty'}`}>
                    {payoutForm.gcashNumber.trim() ? 'Configured ✓' : 'Not Set'}
                  </span>
                </div>

                <div className="vx-grid-2" style={{ gap: 10 }}>
                  <div className="vx-field" style={{ marginBottom: 0 }}>
                    <label className="vx-label" htmlFor="gcashNumber">
                      Mobile Number
                    </label>
                    <input
                      id="gcashNumber"
                      type="text"
                      className="vx-input no-icon"
                      placeholder="09171234567"
                      value={payoutForm.gcashNumber}
                      onChange={(e) => setPayoutForm((p) => ({ ...p, gcashNumber: e.target.value }))}
                    />
                  </div>
                  <div className="vx-field" style={{ marginBottom: 0 }}>
                    <label className="vx-label" htmlFor="gcashName">
                      Account Name
                    </label>
                    <input
                      id="gcashName"
                      type="text"
                      className="vx-input no-icon"
                      placeholder="Juan Dela Cruz"
                      value={payoutForm.gcashName}
                      onChange={(e) => setPayoutForm((p) => ({ ...p, gcashName: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Payout Schedule Tiles */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--vx-gold)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Payout Cadence
              </div>
              <div className="vx-schedule-grid">
                <div className="vx-schedule-tile">
                  <span>Referral &amp; Unilevel</span>
                  <strong className="vx-cadence-pill is-green">Daily</strong>
                </div>
                <div className="vx-schedule-tile">
                  <span>Package Trading</span>
                  <strong className="vx-cadence-pill is-gold">Daily</strong>
                </div>
                <div className="vx-schedule-tile">
                  <span>Leadership / GSV</span>
                  <strong className="vx-cadence-pill is-purple">Monthly</strong>
                </div>
              </div>
            </div>

            {payoutOtpStep && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'rgba(226,193,133,0.06)',
                  border: '1px solid rgba(226,193,133,0.28)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                <MailCheck size={16} style={{ color: 'var(--vx-gold)' }} />
                <div style={{ flex: '1 1 220px', fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
                  Enter the 6-digit Email OTP sent to your email address to save receiving accounts.
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="vx-input no-icon"
                  style={{ width: 140, height: 36, fontFamily: 'ui-monospace, monospace' }}
                  placeholder="6-digit OTP"
                  value={payoutOtp}
                  onChange={(e) => setPayoutOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </div>
            )}

            <div className="vx-payout-footer">
              <span style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                Changes to receiving accounts require Email OTP confirmation.
              </span>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {payoutOtpStep && (
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ height: 40 }}
                    onClick={() => {
                      setPayoutOtpStep(false);
                      setPayoutOtp('');
                    }}
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="vx-btn-primary"
                  style={{ width: 'auto', padding: '0 20px', height: 40 }}
                  disabled={payoutSaving}
                >
                  {payoutSaving
                    ? 'Processing...'
                    : payoutOtpStep
                      ? 'Verify OTP & Save Accounts'
                      : 'Save Receiving Accounts'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* 5. Alerts Tab */}
      {tab === 'alerts' && (
        <section className="vx-settings-card" aria-label="Alert Preferences">
          <div className="vx-active-eyebrow">
            <Sparkles size={14} /> Notification &amp; Alert Preferences
          </div>

          {[
            {
              key: 'activations',
              title: 'Package Activation & Approval Alerts',
              desc: 'Receive updates when crypto proofs are approved or GCash API activates Day 1',
            },
            {
              key: 'dailyYield',
              title: 'Daily Yield & 300% Cap Alerts',
              desc: 'Get notified of daily rate progressions and package completion milestones',
            },
            {
              key: 'referrals',
              title: 'Referral Network & Bonus Alerts',
              desc: 'Instant alerts when new members join your L1–L4 organization or trigger bonuses',
            },
            {
              key: 'security',
              title: 'Security & Withdrawal Alerts',
              desc: 'Critical alerts for password changes, API key updates, and payout requests',
            },
          ].map((item) => {
            const isOn = settings.alerts?.[item.key] ?? true;
            return (
              <div key={item.key} className="vx-setting-row">
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>{item.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--vx-text-muted)' }}>
                    {item.desc}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  className={`vx-switch ${isOn ? 'is-on' : ''}`}
                  onClick={() => {
                    setSettings((prev) => ({
                      ...prev,
                      alerts: { ...(prev.alerts || {}), [item.key]: !isOn },
                    }));
                    showToast('Alert preference updated.');
                  }}
                >
                  <span className="vx-switch-knob" />
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

