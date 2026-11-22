import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  XCircle,
} from 'lucide-react';
import './RegisterPage.css';

const LOGIN_SLIDES = [
  {
    title: 'Welcome Back to VaultX PH',
    subtitle:
      'Access your active packages, daily rate accruals, and referral rewards from one unified dashboard.',
  },
  {
    title: 'Role-Based Workspace Routing',
    subtitle:
      'Automatic secure routing for Members, Operations Admins, and Super Administrators.',
  },
  {
    title: 'Protected Every Step of the Way',
    subtitle:
      'Bcrypt credential security, email OTP verification, and MySQL-backed account integrity.',
  },
];

const ROLE_REDIRECT = {
  super_admin: '/super-admin',
  admin: '/admin',
  user: '/user',
};

export default function LoginPage() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [view, setView] = useState('login'); // 'login' | 'forgot' | 'reset'

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // Forgot / Reset password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [totpCode, setTotpCode] = useState('');

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % LOGIN_SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, rememberMe, totpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requires2fa) {
          setRequires2fa(true);
        }
        setErrorMsg(data.message || 'Invalid credentials.');
        return;
      }

      localStorage.setItem('vaultx_user', JSON.stringify(data.user));
      window.location.href = ROLE_REDIRECT[data.user.role] || '/user';
    } catch {
      setErrorMsg('Network error. Please make sure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Unable to send reset code.');
        return;
      }
      setView('reset');
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail,
          otp: resetOtp,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Unable to reset password.');
        return;
      }

      setSuccessMsg(data.message || 'Password updated. You can now sign in.');
      setIdentifier(resetEmail);
      setPassword('');
      setView('login');
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (email) => {
    setIdentifier(email);
    setPassword('Password123!');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const currentSlide = LOGIN_SLIDES[slideIndex];
  const resetPasswordsMatch =
    confirmNewPassword.length > 0 && newPassword.length > 0 && newPassword === confirmNewPassword;

  return (
    <main className="vx-auth-viewport">
      <section className="vx-auth-shell" aria-label="VaultX PH Sign In">
        {/* Left Showcase Panel */}
        <aside className="vx-showcase">
          <div className="vx-showcase-top">
            <a href="/" className="vx-brand" aria-label="VaultX PH Home">
              <img
                src="/vaultx.png"
                alt="VaultX PH"
                style={{ height: 56, width: 'auto', objectFit: 'contain', display: 'block', margin: '-10px 0' }}
              />
            </a>

            <a href="/" className="vx-back-pill">
              Create account <ArrowRight size={14} />
            </a>
          </div>

          <div className="vx-showcase-center">
            <div className="vx-badge">
              <Sparkles size={13} /> Member Access
            </div>
            <div className="vx-feature-cards">
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Access Roles</span>
                <span className="vx-mini-stat-value">User • Admin • Super Admin</span>
              </div>
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Session Security</span>
                <span className="vx-mini-stat-value">Encrypted Auth</span>
              </div>
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Support</span>
                <span className="vx-mini-stat-value">24/7 Account Recovery</span>
              </div>
            </div>
          </div>

          <div className="vx-showcase-bottom">
            <h2 className="vx-slide-title">{currentSlide.title}</h2>
            <p className="vx-slide-subtitle">{currentSlide.subtitle}</p>
            <div className="vx-slide-bars" role="tablist" aria-label="Login highlights">
              {LOGIN_SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  className={`vx-slide-bar ${idx === slideIndex ? 'is-active' : ''}`}
                  onClick={() => setSlideIndex(idx)}
                />
              ))}
            </div>
          </div>
        </aside>

        {/* Right Form Panel */}
        <div className="vx-form-panel">
          {view === 'login' && (
            <>
              <div className="vx-form-header">
                <h1 className="vx-form-title">
                  Sign in to <span>VaultX</span>
                </h1>
                <p className="vx-form-sub">
                  New to VaultX PH?{' '}
                  <a href="/" className="vx-link-gold">
                    Create an account
                  </a>
                </p>
              </div>

              <form className="vx-form" onSubmit={handleLogin}>
                {successMsg && (
                  <div className="vx-alert is-success" role="status">
                    <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{successMsg}</span>
                  </div>
                )}

                <div className="vx-field">
                  <label className="vx-label" htmlFor="identifier">
                    Email or Username
                  </label>
                  <div className="vx-input-wrap">
                    <span className="vx-input-icon">
                      <User size={16} />
                    </span>
                    <input
                      id="identifier"
                      type="text"
                      className="vx-input"
                      placeholder="you@vaultxph.com or username"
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
                  <label className="vx-label" htmlFor="loginPassword">
                    Password
                  </label>
                  <div className="vx-input-wrap">
                    <span className="vx-input-icon">
                      <Lock size={16} />
                    </span>
                    <input
                      id="loginPassword"
                      type={showPassword ? 'text' : 'password'}
                      className="vx-input has-toggle"
                      placeholder="Enter your password"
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
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                {requires2fa && (
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="totpCode">
                      Google Authenticator 2FA Code
                    </label>
                    <input
                      id="totpCode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      className="vx-input no-icon"
                      placeholder="Enter 6-digit authenticator code"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                    />
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <label className="vx-terms" style={{ marginTop: 0 }}>
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Remember me</span>
                  </label>

                  <button
                    type="button"
                    className="vx-link-gold"
                    onClick={() => {
                      setView('forgot');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      fontSize: '0.83rem',
                    }}
                  >
                    Forgot password?
                  </button>
                </div>

                {errorMsg && (
                  <div className="vx-alert is-error" role="alert">
                    <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button type="submit" className="vx-btn-primary" disabled={submitting}>
                  {submitting ? 'Signing in...' : 'Sign In'}
                  {!submitting && <ArrowRight size={17} />}
                </button>

                <div
                  style={{
                    marginTop: 6,
                    paddingTop: 12,
                    borderTop: '1px solid var(--vx-border-subtle)',
                  }}
                >
                  <div className="vx-label" style={{ marginBottom: 8 }}>
                    Dev Quick Fill <span className="vx-label-optional">Password: Password123!</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 34, fontSize: '0.78rem' }}
                      onClick={() => quickFill('superadmin@vaultxph.com')}
                    >
                      Super Admin
                    </button>
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 34, fontSize: '0.78rem' }}
                      onClick={() => quickFill('admin@vaultxph.com')}
                    >
                      Admin
                    </button>
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 34, fontSize: '0.78rem' }}
                      onClick={() => quickFill('user@vaultxph.com')}
                    >
                      User
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}

          {view === 'forgot' && (
            <>
              <div className="vx-form-header">
                <div className="vx-badge" style={{ marginBottom: 10 }}>
                  <KeyRound size={13} /> Password Recovery
                </div>
                <h1 className="vx-form-title">
                  Reset <span>password</span>
                </h1>
                <p className="vx-form-sub">
                  Enter your registered email address and we&apos;ll send a 6-digit recovery code.
                </p>
              </div>

              <form className="vx-form" onSubmit={handleForgotSubmit}>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="resetEmail">
                    Email Address
                  </label>
                  <div className="vx-input-wrap">
                    <span className="vx-input-icon">
                      <Mail size={16} />
                    </span>
                    <input
                      id="resetEmail"
                      type="email"
                      className="vx-input"
                      placeholder="you@vaultxph.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="vx-alert is-error" role="alert">
                    <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button type="submit" className="vx-btn-primary" disabled={submitting}>
                  {submitting ? 'Sending code...' : 'Send Recovery Code'}
                  {!submitting && <ArrowRight size={17} />}
                </button>

                <button
                  type="button"
                  className="vx-btn-ghost"
                  onClick={() => {
                    setView('login');
                    setErrorMsg('');
                  }}
                >
                  <ArrowLeft size={15} /> Back to Sign In
                </button>
              </form>
            </>
          )}

          {view === 'reset' && (
            <>
              <div className="vx-form-header">
                <h1 className="vx-form-title">
                  Set new <span>password</span>
                </h1>
                <p className="vx-form-sub">
                  Enter the 6-digit code sent to <strong style={{ color: '#f8fafc' }}>{resetEmail}</strong>.
                </p>
              </div>

              <form className="vx-form" onSubmit={handleResetSubmit}>
                <div className="vx-alert is-info">
                  <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    Check your email inbox (or spam folder) for the 6-digit recovery code.
                  </span>
                </div>

                <div className="vx-field">
                  <label className="vx-label" htmlFor="resetOtp">
                    6-Digit OTP Code
                  </label>
                  <input
                    id="resetOtp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="vx-input no-icon"
                    placeholder="Enter 6-digit code"
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                  />
                </div>

                <div className="vx-grid-2">
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="newPassword">
                      New Password
                    </label>
                    <input
                      id="newPassword"
                      type="password"
                      className="vx-input no-icon"
                      placeholder="Min 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="confirmNewPassword">
                      Confirm Password
                    </label>
                    <input
                      id="confirmNewPassword"
                      type="password"
                      className={`vx-input no-icon ${
                        confirmNewPassword
                          ? resetPasswordsMatch
                            ? 'is-valid'
                            : 'is-invalid'
                          : ''
                      }`}
                      placeholder="Confirm password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="vx-alert is-error" role="alert">
                    <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button type="submit" className="vx-btn-primary" disabled={submitting}>
                  {submitting ? 'Updating...' : 'Update Password'}
                  {!submitting && <CheckCircle2 size={17} />}
                </button>
              </form>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
