import React, { useState } from 'react';
import {
  ArrowRight,
  Crown,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import './AdminLoginPage.css';
import LoginLoadingScreen from '../components/LoginLoadingScreen';

export default function MasterAdminLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [redirecting, setRedirecting] = useState(false);

  const isMasterHost = window.location.hostname.toLowerCase().startsWith('master.');

  const handleMasterLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          totpCode: totpCode.trim() || undefined,
          masterOnly: true,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.requires2fa) {
          setRequires2fa(true);
        }
        setErrorMsg(data.message || 'Invalid Master Admin credentials.');
        return;
      }

      if (!data.user || data.user.role !== 'super_admin') {
        setErrorMsg('Access denied. Master Admin (super_admin) clearance required.');
        return;
      }

      localStorage.setItem('vaultx_user', JSON.stringify(data.user));
      setRedirecting(true);
      setTimeout(() => {
        window.location.href = isMasterHost ? '/' : '/master';
      }, 2200);
    } catch {
      setErrorMsg('Network error. Please make sure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  if (redirecting) {
    return <LoginLoadingScreen isAdmin />;
  }

  return (
    <main className="vx-admin-login-bg">
      <section className="vx-admin-card" aria-label="VaultX Master Admin Login">
        <div className="vx-admin-card-bar">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Crown size={12} color="var(--vx-gold)" /> Master Governance Node
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--vx-success)' }}>
            <span className="vx-pulse-dot" /> Super Admin Only
          </span>
        </div>

        <div className="vx-admin-card-body">
          <div className="vx-admin-brand-center">
            <img
              src="/vaultx.png"
              alt="VaultX PH"
              style={{ height: 60, width: 'auto', objectFit: 'contain', margin: '-6px 0' }}
            />
            <h1>
              Master <span>Admin</span>
            </h1>
            <p>Restricted to Developer / Super Admin (master.vaultxph.vip)</p>
          </div>

          <form className="vx-form" onSubmit={handleMasterLogin}>
            <div className="vx-field">
              <label className="vx-label" htmlFor="masterIdentifier">
                Master Admin Email or Username
              </label>
              <div className="vx-input-wrap">
                <span className="vx-input-icon">
                  <User size={16} />
                </span>
                <input
                  id="masterIdentifier"
                  type="text"
                  className="vx-input"
                  placeholder="superadmin@vaultxph.com"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className="vx-field">
              <label className="vx-label" htmlFor="masterPassword">
                Master Password
              </label>
              <div className="vx-input-wrap">
                <span className="vx-input-icon">
                  <Lock size={16} />
                </span>
                <input
                  id="masterPassword"
                  type={showPassword ? 'text' : 'password'}
                  className="vx-input has-toggle"
                  placeholder="Enter Master Admin password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="vx-eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {requires2fa && (
              <div className="vx-field">
                <label className="vx-label" htmlFor="masterTotp">
                  Google Authenticator (6-Digit Code)
                </label>
                <div className="vx-input-wrap">
                  <span className="vx-input-icon">
                    <ShieldCheck size={16} />
                  </span>
                  <input
                    id="masterTotp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="vx-input"
                    placeholder="Enter 6-digit 2FA code"
                    value={totpCode}
                    onChange={(e) => {
                      setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg('');
                    }}
                    autoComplete="one-time-code"
                    autoFocus
                    required
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="vx-alert is-error" role="alert">
                <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <button type="submit" className="vx-btn-primary" disabled={submitting}>
              {submitting ? 'Verifying Master Clearance...' : 'Authenticate Master Console'}
              {!submitting && <ArrowRight size={17} />}
            </button>
          </form>
        </div>

        <div className="vx-admin-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--vx-gold)' }}>
            <ShieldCheck size={13} /> Master RBAC Enforced
          </span>
          <span>Admins Blocked</span>
        </div>
      </section>
    </main>
  );
}

