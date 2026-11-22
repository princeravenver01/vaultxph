import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Tag,
  User,
  XCircle,
} from 'lucide-react';
import CountryPhoneInput from '../components/CountryPhoneInput';
import './RegisterPage.css';

const SLIDES = [
  {
    title: 'Precision Wealth, Built for Security',
    subtitle:
      'Access institutional-grade account protection, transparent package tiers, and real-time portfolio tracking.',
  },
  {
    title: 'Fast Onboarding & Instant Verification',
    subtitle:
      'Create your VaultX PH profile in under a minute and activate your account with secure email OTP verification.',
  },
  {
    title: 'Unified Multi-Tier Ecosystem',
    subtitle:
      'Manage your activation packages, referral rewards, and daily rates from one sleek dashboard.',
  },
];

function getPasswordStrength(password) {
  if (!password) return { score: 0, label: '', color: 'rgba(255,255,255,0.1)' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: '#f87171' };
  if (score === 2) return { score: 2, label: 'Fair', color: '#fbbf24' };
  if (score === 3) return { score: 3, label: 'Good', color: '#38bdf8' };
  return { score: 4, label: 'Strong', color: '#34d399' };
}

export default function RegisterPage() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [step, setStep] = useState('register'); // 'register' | 'otp' | 'verified'

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    username: '',
    email: '',
    mobileNumber: '',
    password: '',
    confirmPassword: '',
    referralCode: '',
    agreeTerms: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // OTP state
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifiedUser, setVerifiedUser] = useState(null);
  const otpRefs = useRef([]);

  // Real-time username availability state
  const [usernameCheck, setUsernameCheck] = useState({ status: 'idle', message: '' });

  useEffect(() => {
    const raw = form.username.trim();
    if (!raw) {
      setUsernameCheck({ status: 'idle', message: '' });
      return undefined;
    }

    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(raw)) {
      setUsernameCheck({
        status: 'invalid',
        message: '3-30 chars (letters, numbers, _, ., -)',
      });
      return undefined;
    }

    const controller = new AbortController();
    setUsernameCheck({ status: 'checking', message: 'Checking availability...' });

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/auth/check-username?username=${encodeURIComponent(raw)}`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (data.available) {
          setUsernameCheck({ status: 'available', message: 'Username available' });
        } else {
          setUsernameCheck({
            status: data.reason === 'invalid' ? 'invalid' : 'taken',
            message: data.message || 'Username is already taken',
          });
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setUsernameCheck({ status: 'idle', message: '' });
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.username]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref');
      if (ref && ref.trim()) {
        const cleanRef = ref.trim();
        setForm((prev) => ({ ...prev, referralCode: cleanRef }));
        fetch('/api/referrals/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanRef }),
        }).catch(() => {});
      }
    } catch {
      // ignore URL errors
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const strength = useMemo(() => getPasswordStrength(form.password), [form.password]);

  const hasConfirmTyped = form.confirmPassword.length > 0;
  const passwordsMatch =
    hasConfirmTyped && form.password.length > 0 && form.password === form.confirmPassword;

  const handleChange = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errorMsg) setErrorMsg('');
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (usernameCheck.status === 'taken' || usernameCheck.status === 'invalid') {
      setErrorMsg(usernameCheck.message || 'Please choose an available username.');
      return;
    }

    if (form.password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (form.password !== form.confirmPassword) {
      setErrorMsg('Passwords do not match. Please check and try again.');
      return;
    }

    if (!form.agreeTerms) {
      setErrorMsg('Please agree to the Terms & Conditions to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: form.firstName,
          lastName: form.lastName,
          username: form.username,
          email: form.email,
          mobileNumber: form.mobileNumber,
          password: form.password,
          confirmPassword: form.confirmPassword,
          referralCode: form.referralCode.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Registration failed.');
        return;
      }

      setStep('otp');
      setResendCooldown(30);
      setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch {
      setErrorMsg('Network error. Please make sure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpChange = (index, value) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    if (errorMsg) setErrorMsg('');

    if (digit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] || '');
    setOtpDigits(next);
    const focusIndex = Math.min(pasted.length, 5);
    otpRefs.current[focusIndex]?.focus();
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const otp = otpDigits.join('');
    if (otp.length !== 6) {
      setErrorMsg('Please enter the complete 6-digit OTP code.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Invalid OTP code.');
        return;
      }
      localStorage.setItem('vaultx_user', JSON.stringify(data.user));
      window.location.href = '/user';
    } catch {
      setErrorMsg('Network error while verifying OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Could not resend OTP.');
        return;
      }
      setResendCooldown(30);
    } catch {
      setErrorMsg('Network error while resending OTP.');
    }
  };

  const currentSlide = SLIDES[slideIndex];

  return (
    <main className="vx-auth-viewport">
      <section className="vx-auth-shell" aria-label="VaultX PH Registration">
        {/* Left Visual Showcase Panel */}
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
              <ArrowLeft size={14} /> Back to website
            </a>
          </div>

          <div className="vx-showcase-center">
            <div className="vx-badge">
              <Sparkles size={13} /> Account Activation
            </div>
            <div className="vx-feature-cards">
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Platform Security</span>
                <span className="vx-mini-stat-value">256-Bit Encrypted</span>
              </div>
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Payment Channels</span>
                <span className="vx-mini-stat-value">USDT TRC20 &amp; GoTyme</span>
              </div>
              <div className="vx-mini-stat">
                <span className="vx-mini-stat-label">Verification</span>
                <span className="vx-mini-stat-value">Email OTP Protected</span>
              </div>
            </div>
          </div>

          <div className="vx-showcase-bottom">
            <h2 className="vx-slide-title">{currentSlide.title}</h2>
            <p className="vx-slide-subtitle">{currentSlide.subtitle}</p>
            <div className="vx-slide-bars" role="tablist" aria-label="Feature highlights">
              {SLIDES.map((s, idx) => (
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
          {step === 'register' && (
            <>
              <div className="vx-form-header">
                <h1 className="vx-form-title">
                  Create an <span>account</span>
                </h1>
              </div>

              <form className="vx-form" onSubmit={handleRegisterSubmit} noValidate>
                <div className="vx-grid-2">
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="firstName">
                      First Name
                    </label>
                    <div className="vx-input-wrap">
                      <span className="vx-input-icon">
                        <User size={16} />
                      </span>
                      <input
                        id="firstName"
                        type="text"
                        className="vx-input"
                        placeholder="Juan"
                        value={form.firstName}
                        onChange={handleChange('firstName')}
                        required
                      />
                    </div>
                  </div>

                  <div className="vx-field">
                    <label className="vx-label" htmlFor="lastName">
                      Last Name
                    </label>
                    <div className="vx-input-wrap">
                      <span className="vx-input-icon">
                        <User size={16} />
                      </span>
                      <input
                        id="lastName"
                        type="text"
                        className="vx-input"
                        placeholder="Dela Cruz"
                        value={form.lastName}
                        onChange={handleChange('lastName')}
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="vx-grid-2">
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="username">
                      Username
                    </label>
                    <div className="vx-input-wrap">
                      <span className="vx-input-icon">
                        <User size={16} />
                      </span>
                      <input
                        id="username"
                        type="text"
                        className={`vx-input ${
                          usernameCheck.status === 'available'
                            ? 'is-valid'
                            : usernameCheck.status === 'taken' || usernameCheck.status === 'invalid'
                              ? 'is-invalid'
                              : ''
                        }`}
                        placeholder="juandelacruz"
                        value={form.username}
                        onChange={handleChange('username')}
                        autoComplete="username"
                        required
                      />
                    </div>
                    {usernameCheck.status !== 'idle' && (
                      <div
                        className={`vx-match-indicator ${
                          usernameCheck.status === 'available'
                            ? 'is-match'
                            : usernameCheck.status === 'checking'
                              ? ''
                              : 'is-mismatch'
                        }`}
                        style={
                          usernameCheck.status === 'checking'
                            ? { color: 'var(--vx-text-muted)' }
                            : undefined
                        }
                        role="status"
                        aria-live="polite"
                      >
                        {usernameCheck.status === 'available' && <CheckCircle2 size={13} />}
                        {(usernameCheck.status === 'taken' || usernameCheck.status === 'invalid') && (
                          <XCircle size={13} />
                        )}
                        <span>{usernameCheck.message}</span>
                      </div>
                    )}
                  </div>

                  <div className="vx-field">
                    <label className="vx-label" htmlFor="mobileNumber">
                      Mobile Number
                    </label>
                    <CountryPhoneInput
                      id="mobileNumber"
                      value={form.mobileNumber}
                      onChange={(fullNumber) => {
                        setForm((prev) => ({ ...prev, mobileNumber: fullNumber }));
                        if (errorMsg) setErrorMsg('');
                      }}
                      required
                    />
                  </div>
                </div>

                <div className="vx-field">
                  <label className="vx-label" htmlFor="email">
                    Email Address
                  </label>
                  <div className="vx-input-wrap">
                    <span className="vx-input-icon">
                      <Mail size={16} />
                    </span>
                    <input
                      id="email"
                      type="email"
                      className="vx-input"
                      placeholder="you@vaultxph.com"
                      value={form.email}
                      onChange={handleChange('email')}
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>

                <div className="vx-grid-2">
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="password">
                      Password
                    </label>
                    <div className="vx-input-wrap">
                      <span className="vx-input-icon">
                        <Lock size={16} />
                      </span>
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        className="vx-input has-toggle"
                        placeholder="Min 8 characters"
                        value={form.password}
                        onChange={handleChange('password')}
                        autoComplete="new-password"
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
                    {form.password && (
                      <div className="vx-strength-row">
                        <div className="vx-strength-bars">
                          {[1, 2, 3, 4].map((lvl) => (
                            <span
                              key={lvl}
                              className="vx-strength-bar"
                              style={{
                                background:
                                  strength.score >= lvl ? strength.color : 'rgba(255,255,255,0.1)',
                              }}
                            />
                          ))}
                        </div>
                        <span className="vx-strength-text" style={{ color: strength.color }}>
                          {strength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="vx-field">
                    <label className="vx-label" htmlFor="confirmPassword">
                      Re-enter Password
                    </label>
                    <div className="vx-input-wrap">
                      <span className="vx-input-icon">
                        <Lock size={16} />
                      </span>
                      <input
                        id="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        className={`vx-input has-toggle ${
                          hasConfirmTyped ? (passwordsMatch ? 'is-valid' : 'is-invalid') : ''
                        }`}
                        placeholder="Confirm password"
                        value={form.confirmPassword}
                        onChange={handleChange('confirmPassword')}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="vx-eye-btn"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    {hasConfirmTyped && (
                      <div
                        className={`vx-match-indicator ${
                          passwordsMatch ? 'is-match' : 'is-mismatch'
                        }`}
                        role="status"
                        aria-live="polite"
                      >
                        {passwordsMatch ? (
                          <>
                            <CheckCircle2 size={13} /> Passwords match
                          </>
                        ) : (
                          <>
                            <XCircle size={13} /> Passwords do not match
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="vx-field">
                  <label className="vx-label" htmlFor="referralCode">
                    Referral Code <span className="vx-label-optional">Optional</span>
                  </label>
                  <div className="vx-input-wrap">
                    <span className="vx-input-icon">
                      <Tag size={16} />
                    </span>
                    <input
                      id="referralCode"
                      type="text"
                      className="vx-input"
                      placeholder="Enter referral code (if any)"
                      value={form.referralCode}
                      onChange={handleChange('referralCode')}
                    />
                  </div>
                </div>

                <label className="vx-terms">
                  <input
                    type="checkbox"
                    checked={form.agreeTerms}
                    onChange={handleChange('agreeTerms')}
                  />
                  <span>
                    I agree to the{' '}
                    <a href="/terms" className="vx-link-gold">
                      Terms &amp; Conditions
                    </a>
                  </span>
                </label>

                {errorMsg && (
                  <div className="vx-alert is-error" role="alert">
                    <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button type="submit" className="vx-btn-primary" disabled={submitting}>
                  {submitting ? 'Creating Account...' : 'Create Account'}
                  {!submitting && <ArrowRight size={17} />}
                </button>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    paddingTop: 6,
                    borderTop: '1px solid var(--vx-border-subtle)',
                  }}
                >
                  <p
                    className="vx-form-sub"
                    style={{ textAlign: 'center', fontSize: '0.8rem', margin: 0 }}
                  >
                    Already have an account?
                  </p>
                  <a href="/login" className="vx-btn-ghost" style={{ height: 38, width: '100%' }}>
                    Login
                  </a>
                </div>
              </form>
            </>
          )}

          {step === 'otp' && (
            <>
              <div className="vx-form-header">
                <div className="vx-badge" style={{ marginBottom: 12 }}>
                  <Mail size={13} /> Email Verification
                </div>
                <h1 className="vx-form-title">
                  Verify your <span>email</span>
                </h1>
                <p className="vx-form-sub">
                  We sent a 6-digit verification code to{' '}
                  <strong style={{ color: '#f8fafc' }}>{form.email}</strong>.
                </p>
              </div>

              <form className="vx-form" onSubmit={handleVerifyOtp}>
                <div className="vx-alert is-info">
                  <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    Check your email inbox (or spam folder) for the 6-digit verification code.
                  </span>
                </div>

                <div className="vx-otp-box-group" onPaste={handleOtpPaste}>
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      aria-label={`OTP digit ${idx + 1}`}
                      className="vx-otp-input"
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    />
                  ))}
                </div>

                {errorMsg && (
                  <div className="vx-alert is-error" role="alert">
                    <XCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button type="submit" className="vx-btn-primary" disabled={submitting}>
                  {submitting ? 'Verifying...' : 'Verify & Activate Account'}
                  {!submitting && <CheckCircle2 size={17} />}
                </button>

                <div className="vx-otp-actions">
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    onClick={() => {
                      setStep('register');
                      setErrorMsg('');
                    }}
                  >
                    <ArrowLeft size={15} /> Back to form
                  </button>

                  <button
                    type="button"
                    className="vx-btn-ghost"
                    disabled={resendCooldown > 0}
                    onClick={handleResendOtp}
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            </>
          )}

          {step === 'verified' && (
            <div className="vx-success-card">
              <div className="vx-alert is-success">
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Your email has been verified and your <strong>VaultX PH</strong> account is now
                  active!
                </span>
              </div>

              <div>
                <h1 className="vx-form-title" style={{ fontSize: '1.55rem' }}>
                  Welcome, <span>{verifiedUser?.firstName || form.firstName}</span>
                </h1>
                <p className="vx-form-sub">
                  You can now sign in to choose your VaultX activation package.
                </p>
              </div>

              <div className="vx-success-meta">
                <div className="vx-meta-item">
                  <small>Username</small>
                  <strong>@{verifiedUser?.username || form.username}</strong>
                </div>
                <div className="vx-meta-item">
                  <small>Account Role</small>
                  <strong style={{ textTransform: 'capitalize' }}>
                    {verifiedUser?.role || 'User'}
                  </strong>
                </div>
                <div className="vx-meta-item">
                  <small>Email</small>
                  <strong>{verifiedUser?.email || form.email}</strong>
                </div>
                <div className="vx-meta-item">
                  <small>Status</small>
                  <strong style={{ color: '#34d399' }}>Active</strong>
                </div>
              </div>

              <a href="/login" className="vx-btn-primary">
                Proceed to Login <ArrowRight size={17} />
              </a>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

