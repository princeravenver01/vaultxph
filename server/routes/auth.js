const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const userRepo = require('../repositories/userRepository');
const totp = require('../utils/totp');
const mailer = require('../utils/mailer');

const router = express.Router();

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function getOtpExpiry() {
  return new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
}

router.get('/check-username', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
      return res.json({
        available: false,
        reason: 'invalid',
        message: '3-30 chars (letters, numbers, _, ., -)',
      });
    }

    const existing = await userRepo.findByUsername(username);
    if (existing) {
      return res.json({
        available: false,
        reason: 'taken',
        message: 'Username is already taken',
      });
    }

    return res.json({
      available: true,
      message: 'Username is available',
    });
  } catch (err) {
    console.error('Check username error:', err);
    return res.status(500).json({ available: false, message: 'Unable to check username' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      username,
      email,
      mobileNumber,
      password,
      confirmPassword,
      referralCode,
    } = req.body || {};

    if (
      !firstName?.trim() ||
      !lastName?.trim() ||
      !username?.trim() ||
      !email?.trim() ||
      !mobileNumber?.trim() ||
      !password ||
      !confirmPassword
    ) {
      return res.status(400).json({
        message: 'Please fill in all required fields.',
      });
    }

    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username.trim())) {
      return res.status(400).json({
        message: 'Username must be 3-30 characters (letters, numbers, _, ., -).',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({
        message: 'Please enter a valid email address.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: 'Password must be at least 8 characters long.',
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Passwords do not match.',
      });
    }

    const existing = await userRepo.findByEmailOrUsername(email, username);
    if (existing) {
      const conflictField =
        existing.email.toLowerCase() === email.trim().toLowerCase()
          ? 'Email address'
          : 'Username';
      return res.status(409).json({
        message: `${conflictField} is already registered.`,
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const otpCode = generateOtp();
    const otpExpiresAt = getOtpExpiry();

    const user = await userRepo.createUser({
      firstName,
      lastName,
      username,
      email,
      mobileNumber,
      passwordHash,
      referredBy: referralCode || null,
      otpCode,
      otpExpiresAt,
    });

    await mailer.sendOtpEmail({
      to: user.email,
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username,
      otpCode,
      purpose: 'Account Activation',
    });

    return res.status(201).json({
      message: 'Account created. Please check your email for the 6-digit verification OTP.',
      requiresOtp: true,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        username: user.username,
        email: user.email,
        role: user.role,
        referralCode: user.referral_code,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({
      message: 'Unable to complete registration. Please try again.',
    });
  }
});

router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body || {};

    if (!email?.trim() || !otp?.trim()) {
      return res.status(400).json({
        message: 'Email and 6-digit OTP are required.',
      });
    }

    const result = await userRepo.verifyUserOtp(email, otp);

    if (!result.ok) {
      const statusMap = {
        USER_NOT_FOUND: 404,
        INVALID_OTP: 400,
        OTP_EXPIRED: 400,
      };
      const messageMap = {
        USER_NOT_FOUND: 'Account not found for this email.',
        INVALID_OTP: 'Invalid verification code. Please check and try again.',
        OTP_EXPIRED: 'Verification code has expired. Please request a new one.',
      };
      return res.status(statusMap[result.reason] || 400).json({
        message: messageMap[result.reason] || 'Verification failed.',
      });
    }

    return res.json({
      message: 'Email verified successfully. Your VaultX PH account is now active.',
      verified: true,
      user: {
        id: result.user.id,
        firstName: result.user.first_name,
        lastName: result.user.last_name,
        username: result.user.username,
        email: result.user.email,
        role: result.user.role,
        status: result.user.status,
      },
    });
  } catch (err) {
    console.error('Verify OTP error:', err);
    return res.status(500).json({
      message: 'Unable to verify OTP. Please try again.',
    });
  }
});

router.post('/resend-otp', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email?.trim()) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const otpCode = generateOtp();
    const user = await userRepo.updateOtp(email, otpCode, getOtpExpiry());
    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    await mailer.sendOtpEmail({
      to: user.email,
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username,
      otpCode,
      purpose: 'Account Activation',
    });

    return res.json({
      message: 'A new verification code has been sent to your email.',
    });
  } catch (err) {
    console.error('Resend OTP error:', err);
    return res.status(500).json({ message: 'Unable to resend OTP.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { identifier, password, totpCode } = req.body || {};
    if (!identifier?.trim() || !password) {
      return res.status(400).json({ message: 'Email/username and password are required.' });
    }

    const existing = await userRepo.findByEmailOrUsername(identifier, identifier);
    if (!existing) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    const fullUser = await userRepo.findByEmail(existing.email);
    const valid = await bcrypt.compare(password, fullUser.password_hash);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    if (!fullUser.email_verified) {
      return res.status(403).json({
        message: 'Please verify your email OTP before logging in.',
        requiresOtp: true,
        email: fullUser.email,
      });
    }

    if (fullUser.two_factor_enabled && fullUser.two_factor_secret) {
      if (!totpCode || !String(totpCode).trim()) {
        return res.status(403).json({
          message: 'Please enter the 6-digit code from Google Authenticator.',
          requires2fa: true,
        });
      }
      if (!totp.verifyTotp(fullUser.two_factor_secret, totpCode)) {
        return res.status(401).json({
          message: 'Invalid Google Authenticator code.',
          requires2fa: true,
        });
      }
    }

    return res.json({
      message: 'Login successful.',
      user: {
        id: fullUser.id,
        firstName: fullUser.first_name,
        lastName: fullUser.last_name,
        username: fullUser.username,
        email: fullUser.email,
        role: fullUser.role,
        referralCode: fullUser.referral_code,
        status: fullUser.status,
        twoFactorEnabled: Boolean(fullUser.two_factor_enabled),
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Unable to sign in. Please try again.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email?.trim()) {
      return res.status(400).json({ message: 'Please enter your registered email address.' });
    }

    const user = await userRepo.findByEmail(email);
    if (!user) {
      return res.status(404).json({ message: 'No account found with that email address.' });
    }

    const otpCode = generateOtp();
    await userRepo.updateOtp(email, otpCode, getOtpExpiry());

    await mailer.sendOtpEmail({
      to: user.email,
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username,
      otpCode,
      purpose: 'Password Reset',
    });

    return res.json({
      message: 'Password reset code sent to your email.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ message: 'Unable to process password reset request.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body || {};
    if (!email?.trim() || !otp?.trim() || !newPassword || !confirmPassword) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match.' });
    }

    const user = await userRepo.findByEmail(email);
    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }
    if (!user.otp_code || user.otp_code !== otp.trim()) {
      return res.status(400).json({ message: 'Invalid verification code.' });
    }
    if (user.otp_expires_at && new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ message: 'Verification code has expired.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await userRepo.updatePassword(email, passwordHash);

    return res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ message: 'Unable to reset password.' });
  }
});

// Request Email OTP for sensitive account settings changes
router.post('/request-otp', async (req, res) => {
  try {
    const { username, email, purpose } = req.body || {};
    const user = username
      ? await userRepo.findByUsername(username)
      : await userRepo.findByEmail(email);
    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }
    const otpCode = generateOtp();
    await userRepo.updateOtp(user.email, otpCode, getOtpExpiry());
    await mailer.sendOtpEmail({
      to: user.email,
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username,
      otpCode,
      purpose: purpose || 'Security Verification',
    });
    return res.json({
      message: `Verification OTP sent to ${user.email}.`,
    });
  } catch (err) {
    console.error('Request OTP error:', err);
    return res.status(500).json({ message: 'Unable to send verification OTP.' });
  }
});

// Update Full Name & Email Address (requires Email OTP)
router.post('/profile', async (req, res) => {
  try {
    const { username, fullName, email, otp } = req.body || {};
    if (!username || !fullName?.trim() || !email?.trim() || !otp?.trim()) {
      return res.status(400).json({ message: 'Full name, email, and verification OTP are required.' });
    }

    const emailNormalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const existingUser = await userRepo.findByUsername(username);
    if (!existingUser) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    if (emailNormalized !== existingUser.email.toLowerCase()) {
      const conflict = await userRepo.findByEmail(emailNormalized);
      if (conflict && conflict.username.toLowerCase() !== existingUser.username.toLowerCase()) {
        return res.status(409).json({ message: 'That email address is already registered to another account.' });
      }
    }

    const otpCheck = await userRepo.verifyStoredOtp(username, otp);
    if (!otpCheck.ok) {
      return res.status(400).json({
        message: otpCheck.reason === 'expired' ? 'OTP has expired.' : 'Invalid Email OTP code.',
      });
    }

    const parts = fullName.trim().split(/\s+/);
    const firstName = parts[0] || existingUser.first_name;
    const lastName = parts.slice(1).join(' ') || existingUser.last_name || '';

    const updated = await userRepo.updateProfile({
      username,
      firstName,
      lastName,
      email: emailNormalized,
    });

    return res.json({
      message: 'Profile updated successfully.',
      user: {
        id: updated.id,
        firstName: updated.first_name,
        lastName: updated.last_name,
        username: updated.username,
        email: updated.email,
        role: updated.role,
        referralCode: updated.referral_code,
        status: updated.status,
        twoFactorEnabled: Boolean(updated.two_factor_enabled),
      },
    });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ message: 'Unable to update profile.' });
  }
});

// Google Authenticator 2FA Setup / Verify / Disable
router.get('/2fa/status', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    const user = await userRepo.findByUsername(username);
    if (!user) return res.status(404).json({ message: 'Account not found.' });
    return res.json({ enabled: Boolean(user.two_factor_enabled) });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to fetch 2FA status.' });
  }
});

router.post('/2fa/setup', async (req, res) => {
  try {
    const { username } = req.body || {};
    const user = await userRepo.findByUsername(username);
    if (!user) return res.status(404).json({ message: 'Account not found.' });

    const secret = totp.generateBase32Secret();
    await userRepo.setPendingTwoFactorSecret(username, secret);
    const otpauthUrl = totp.buildOtpAuthUrl({
      issuer: 'VaultX PH',
      accountName: user.email || user.username,
      secret,
    });
    return res.json({ secret, otpauthUrl });
  } catch (err) {
    console.error('2FA setup error:', err);
    return res.status(500).json({ message: 'Unable to initialize Google Authenticator setup.' });
  }
});

router.post('/2fa/verify', async (req, res) => {
  try {
    const { username, token } = req.body || {};
    const user = await userRepo.findByUsername(username);
    if (!user) return res.status(404).json({ message: 'Account not found.' });

    const secret = user.pending_two_factor_secret || user.two_factor_secret;
    if (!secret) {
      return res.status(400).json({ message: 'Please start 2FA setup first.' });
    }
    if (!totp.verifyTotp(secret, token)) {
      return res.status(400).json({ message: 'Invalid 6-digit Google Authenticator code.' });
    }

    await userRepo.setTwoFactor(username, { enabled: true, secret });
    return res.json({ message: 'Google Authenticator 2FA is now enabled.', enabled: true });
  } catch (err) {
    console.error('2FA verify error:', err);
    return res.status(500).json({ message: 'Unable to verify 2FA code.' });
  }
});

router.post('/2fa/disable', async (req, res) => {
  try {
    const { username, token } = req.body || {};
    const user = await userRepo.findByUsername(username);
    if (!user) return res.status(404).json({ message: 'Account not found.' });

    if (user.two_factor_enabled && user.two_factor_secret) {
      if (!totp.verifyTotp(user.two_factor_secret, token)) {
        return res.status(400).json({ message: 'Enter a valid 6-digit Google Authenticator code to disable 2FA.' });
      }
    }
    await userRepo.setTwoFactor(username, { enabled: false });
    return res.json({ message: 'Two-Factor Authentication disabled.', enabled: false });
  } catch (err) {
    console.error('2FA disable error:', err);
    return res.status(500).json({ message: 'Unable to disable 2FA.' });
  }
});

// Exchange API Keys CRUD
router.get('/api-keys', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) return res.status(400).json({ message: 'Username is required.' });
    const items = await userRepo.getApiKeys(username);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load API keys.' });
  }
});

router.post('/api-keys', async (req, res) => {
  try {
    const { username, exchange, label, apiKey, apiSecret } = req.body || {};
    if (!username || !apiKey?.trim() || !apiSecret?.trim()) {
      return res.status(400).json({ message: 'Exchange, API Key, and API Secret are required.' });
    }
    const item = await userRepo.addApiKey(username, { exchange, label, apiKey, apiSecret });
    if (!item) return res.status(404).json({ message: 'Account not found.' });
    return res.status(201).json({ message: 'API key added securely.', item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to save API key.' });
  }
});

router.delete('/api-keys/:id', async (req, res) => {
  try {
    const username = String(req.query.username || req.body?.username || '').trim();
    if (!username) return res.status(400).json({ message: 'Username is required.' });
    const removed = await userRepo.deleteApiKey(username, req.params.id);
    if (!removed) return res.status(404).json({ message: 'API key not found.' });
    return res.json({ message: 'API key removed.' });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to delete API key.' });
  }
});

// Receiving Payout Accounts (USDT TRC20 & GCash) - OTP required to configure/update
router.get('/payout-accounts', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) return res.status(400).json({ message: 'Username is required.' });
    const accounts = await userRepo.getPayoutAccounts(username);
    return res.json({ accounts });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load receiving accounts.' });
  }
});

router.put('/payout-accounts', async (req, res) => {
  try {
    const { username, usdtWallet, gcashNumber, gcashName, otp } = req.body || {};
    if (!username) return res.status(400).json({ message: 'Username is required.' });
    if (!otp?.trim()) {
      return res.status(400).json({ message: 'Email OTP is required to configure or update receiving accounts.' });
    }

    const trimmedUsdt = String(usdtWallet || '').trim();
    const trimmedGcash = String(gcashNumber || '').trim();
    const trimmedGcashName = String(gcashName || '').trim();

    if (trimmedUsdt && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmedUsdt)) {
      return res.status(400).json({
        message: 'Please enter a valid USDT (TRC20) wallet address starting with T (34 characters).',
      });
    }
    if (trimmedGcash && !/^(09|\+639)\d{9}$/.test(trimmedGcash.replace(/\s|-/g, ''))) {
      return res.status(400).json({
        message: 'Please enter a valid PH GCash mobile number (e.g., 09171234567).',
      });
    }

    const otpCheck = await userRepo.verifyStoredOtp(username, otp);
    if (!otpCheck.ok) {
      return res.status(400).json({
        message: otpCheck.reason === 'expired' ? 'OTP has expired.' : 'Invalid Email OTP code.',
      });
    }

    const accounts = await userRepo.updatePayoutAccounts(username, {
      usdtWallet: trimmedUsdt,
      gcashNumber: trimmedGcash.replace(/\s|-/g, ''),
      gcashName: trimmedGcashName,
    });
    return res.json({
      message: 'Receiving accounts updated successfully.',
      accounts,
    });
  } catch (err) {
    console.error('Update payout accounts error:', err);
    return res.status(500).json({ message: 'Unable to update receiving accounts.' });
  }
});

module.exports = router;

