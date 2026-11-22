import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Shield,
  Terminal,
  User,
  XCircle,
} from 'lucide-react';
import './AdminLoginPage.css';

const ADMIN_ROLE_REDIRECT = {
  super_admin: '/super-admin',
  admin: '/admin',
};

export default function AdminLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.message || 'Invalid administrator credentials.');
        return;
      }

      if (data.user.role !== 'admin' && data.user.role !== 'super_admin') {
        setErrorMsg('Access restricted to Admin and Super Admin accounts.');
        return;
      }

      localStorage.setItem('vaultx_user', JSON.stringify(data.user));
      window.location.href = ADMIN_ROLE_REDIRECT[data.user.role] || '/admin';
    } catch {
      setErrorMsg('Network error. Please make sure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (email) => {
    setIdentifier(email);
    setPassword('Password123!');
    setErrorMsg('');
  };

  return (
    <main className="vx-admin-login-bg">
      <section className="vx-admin-card" aria-label="VaultX Operations Console Login">
        {/* Top Security Telemetry Bar */}
        <div className="vx-admin-card-bar">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Terminal size={12} color="var(--vx-gold)" /> Governance Node
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--vx-success)' }}>
            <span className="vx-pulse-dot" /> Encrypted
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
              Operations <span>Console</span>
            </h1>
            <p>Authorized Admin &amp; Super Admin access only</p>
          </div>

          <form className="vx-form" onSubmit={handleAdminLogin}>
            <div className="vx-field">
              <label className="vx-label" htmlFor="adminIdentifier">
                Admin Email or Username
              </label>
              <div className="vx-input-wrap">
                <span className="vx-input-icon">
                  <User size={16} />
                </span>
                <input
                  id="adminIdentifier"
                  type="text"
                  className="vx-input"
                  placeholder="admin@vaultxph.com"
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
              <label className="vx-label" htmlFor="adminPassword">
                Password
              </label>
              <div className="vx-input-wrap">
                <span className="vx-input-icon">
                  <Lock size={16} />
                </span>
                <input
                  id="adminPassword"
                  type={showPassword ? 'text' : 'password'}
                  className="vx-input has-toggle"
                  placeholder="Enter administrator password"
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

            {errorMsg && (
              <div className="vx-alert is-error" role="alert">
                <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <button type="submit" className="vx-btn-primary" disabled={submitting}>
              {submitting ? 'Verifying Clearance...' : 'Authenticate to Console'}
              {!submitting && <ArrowRight size={17} />}
            </button>

            <div
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--vx-border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>
                Dev Fill:
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  onClick={() => quickFill('admin@vaultxph.com')}
                >
                  <Shield size={12} /> Admin
                </button>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  onClick={() => quickFill('superadmin@vaultxph.com')}
                >
                  <Crown size={12} /> Super Admin
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="vx-admin-footer">
          <a href="/login" className="vx-link-gold" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <ArrowLeft size={13} /> User Login
          </a>
          <span>RBAC Protected</span>
        </div>
      </section>
    </main>
  );
}
