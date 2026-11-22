const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { dbDriver, getPool } = require('../config/db');

// File-backed dev store used when DB_DRIVER=memory so registered users persist across restarts
const DEV_STORE_PATH = path.join(__dirname, '..', 'data', 'dev-users.json');

function getSeedUsers() {
  const defaultDevHash = bcrypt.hashSync('Password123!', 10);
  return [
    {
      id: 1,
      first_name: 'VaultX',
      last_name: 'SuperAdmin',
      username: 'superadmin',
      email: 'superadmin@vaultxph.com',
      mobile_number: '+639170000001',
      password_hash: defaultDevHash,
      role: 'super_admin',
      referral_code: 'VX-SUPER',
      referred_by: null,
      email_verified: 1,
      otp_code: null,
      otp_expires_at: null,
      status: 'active',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      first_name: 'VaultX',
      last_name: 'Admin',
      username: 'admin',
      email: 'admin@vaultxph.com',
      mobile_number: '+639170000002',
      password_hash: defaultDevHash,
      role: 'admin',
      referral_code: 'VX-ADMIN',
      referred_by: null,
      email_verified: 1,
      otp_code: null,
      otp_expires_at: null,
      status: 'active',
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      first_name: 'Juan',
      last_name: 'Member',
      username: 'user',
      email: 'user@vaultxph.com',
      mobile_number: '+639170000003',
      password_hash: defaultDevHash,
      role: 'user',
      referral_code: 'VX-USER1',
      referred_by: 'VX-ADMIN',
      email_verified: 1,
      otp_code: null,
      otp_expires_at: null,
      status: 'active',
      created_at: new Date().toISOString(),
    },
  ];
}

function loadMemoryUsers() {
  try {
    if (fs.existsSync(DEV_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DEV_STORE_PATH, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read dev-users.json, re-seeding:', err.message);
  }
  const seeded = getSeedUsers();
  saveMemoryUsers(seeded);
  return seeded;
}

function saveMemoryUsers(users) {
  try {
    fs.mkdirSync(path.dirname(DEV_STORE_PATH), { recursive: true });
    fs.writeFileSync(DEV_STORE_PATH, JSON.stringify(users, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist dev-users.json:', err.message);
  }
}

const memoryUsers = dbDriver === 'memory' ? loadMemoryUsers() : [];
let memoryIdCounter =
  memoryUsers.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;

function generateNextMemberId(users = memoryUsers) {
  let maxNum = 0;
  for (const u of users || []) {
    const match = /^VLTX-PH-A-(\d+)$/i.exec(String(u.referral_code || '').trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `VLTX-PH-A-${String(maxNum + 1).padStart(6, '0')}`;
}

async function findByEmailOrUsername(email, username) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim().toLowerCase();

  if (dbDriver === 'memory') {
    return (
      memoryUsers.find(
        (u) =>
          u.email.toLowerCase() === normalizedEmail ||
          u.username.toLowerCase() === normalizedUsername
      ) || null
    );
  }

  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT id, email, username, email_verified FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1',
    [normalizedEmail, normalizedUsername]
  );
  return rows[0] || null;
}

async function findByEmail(email) {
  const normalizedEmail = email.trim().toLowerCase();

  if (dbDriver === 'memory') {
    return memoryUsers.find((u) => u.email.toLowerCase() === normalizedEmail) || null;
  }

  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1',
    [normalizedEmail]
  );
  return rows[0] || null;
}

async function findByUsername(username) {
  const normalizedUsername = username.trim().toLowerCase();

  if (dbDriver === 'memory') {
    return memoryUsers.find((u) => u.username.toLowerCase() === normalizedUsername) || null;
  }

  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT id, username FROM users WHERE LOWER(username) = ? LIMIT 1',
    [normalizedUsername]
  );
  return rows[0] || null;
}

async function createUser({
  firstName,
  lastName,
  username,
  email,
  mobileNumber,
  passwordHash,
  referredBy,
  otpCode,
  otpExpiresAt,
}) {
  let ownReferralCode;
  if (dbDriver === 'memory') {
    ownReferralCode = generateNextMemberId(memoryUsers);
  } else {
    const pool = getPool();
    const [existingCodes] = await pool.execute(
      "SELECT referral_code FROM users WHERE referral_code LIKE 'VLTX-PH-A-%'"
    );
    ownReferralCode = generateNextMemberId(existingCodes);
  }
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim();

  if (dbDriver === 'memory') {
    const newUser = {
      id: memoryIdCounter++,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      username: normalizedUsername,
      email: normalizedEmail,
      mobile_number: mobileNumber.trim(),
      password_hash: passwordHash,
      role: 'user',
      referral_code: ownReferralCode,
      referred_by: referredBy ? referredBy.trim() : null,
      email_verified: 0,
      otp_code: otpCode,
      otp_expires_at: otpExpiresAt,
      status: 'pending',
      created_at: new Date(),
    };
    memoryUsers.push(newUser);
    saveMemoryUsers(memoryUsers);
    return newUser;
  }

  const pool = getPool();
  const [result] = await pool.execute(
    `INSERT INTO users
      (first_name, last_name, username, email, mobile_number, password_hash, role, referral_code, referred_by, email_verified, otp_code, otp_expires_at, status)
     VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?, 0, ?, ?, 'pending')`,
    [
      firstName.trim(),
      lastName.trim(),
      normalizedUsername,
      normalizedEmail,
      mobileNumber.trim(),
      passwordHash,
      ownReferralCode,
      referredBy ? referredBy.trim() : null,
      otpCode,
      otpExpiresAt,
    ]
  );

  return {
    id: result.insertId,
    first_name: firstName.trim(),
    last_name: lastName.trim(),
    username: normalizedUsername,
    email: normalizedEmail,
    role: 'user',
    referral_code: ownReferralCode,
    email_verified: 0,
    status: 'pending',
  };
}

async function verifyUserOtp(email, otpCode) {
  const user = await findByEmail(email);
  if (!user) {
    return { ok: false, reason: 'USER_NOT_FOUND' };
  }

  if (user.email_verified) {
    return { ok: true, alreadyVerified: true, user };
  }

  if (!user.otp_code || user.otp_code !== otpCode.trim()) {
    return { ok: false, reason: 'INVALID_OTP' };
  }

  if (user.otp_expires_at && new Date(user.otp_expires_at) < new Date()) {
    return { ok: false, reason: 'OTP_EXPIRED' };
  }

  if (dbDriver === 'memory') {
    user.email_verified = 1;
    user.otp_code = null;
    user.otp_expires_at = null;
    user.status = 'active';
    saveMemoryUsers(memoryUsers);
    return { ok: true, user };
  }

  const pool = getPool();
  await pool.execute(
    `UPDATE users
     SET email_verified = 1, otp_code = NULL, otp_expires_at = NULL, status = 'active'
     WHERE id = ?`,
    [user.id]
  );

  return { ok: true, user: { ...user, email_verified: 1, status: 'active' } };
}

async function updateOtp(email, otpCode, otpExpiresAt) {
  const user = await findByEmail(email);
  if (!user) {
    return null;
  }

  if (dbDriver === 'memory') {
    user.otp_code = otpCode;
    user.otp_expires_at = otpExpiresAt;
    saveMemoryUsers(memoryUsers);
    return user;
  }

  const pool = getPool();
  await pool.execute(
    'UPDATE users SET otp_code = ?, otp_expires_at = ? WHERE id = ?',
    [otpCode, otpExpiresAt, user.id]
  );
  return user;
}

async function updatePassword(email, passwordHash) {
  const user = await findByEmail(email);
  if (!user) {
    return null;
  }

  if (dbDriver === 'memory') {
    user.password_hash = passwordHash;
    user.otp_code = null;
    user.otp_expires_at = null;
    saveMemoryUsers(memoryUsers);
    return user;
  }

  const pool = getPool();
  await pool.execute(
    'UPDATE users SET password_hash = ?, otp_code = NULL, otp_expires_at = NULL WHERE id = ?',
    [passwordHash, user.id]
  );
  return user;
}

async function getAllUsers() {
  if (dbDriver === 'memory') {
    return memoryUsers;
  }
  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT id, first_name, last_name, username, email, role, referral_code, referred_by, status, created_at FROM users'
  );
  return rows;
}

async function verifyStoredOtp(username, otpCode) {
  const user = await findByUsername(username);
  if (!user) return { ok: false, reason: 'not_found' };
  const normalizedOtp = String(otpCode || '').trim();
  const isExpired =
    !user.otp_expires_at || new Date(user.otp_expires_at).getTime() < Date.now();

  if (!user.otp_code || user.otp_code !== normalizedOtp || isExpired) {
    return { ok: false, reason: isExpired ? 'expired' : 'invalid' };
  }
  return { ok: true, user };
}

async function updateProfile({ username, firstName, lastName, email }) {
  const user = await findByUsername(username);
  if (!user) return null;

  if (dbDriver === 'memory') {
    if (firstName !== undefined) user.first_name = String(firstName).trim();
    if (lastName !== undefined) user.last_name = String(lastName).trim();
    if (email !== undefined) user.email = String(email).trim().toLowerCase();
    user.otp_code = null;
    user.otp_expires_at = null;
    saveMemoryUsers(memoryUsers);
    return user;
  }

  const pool = getPool();
  const nextFirst = firstName !== undefined ? String(firstName).trim() : user.first_name;
  const nextLast = lastName !== undefined ? String(lastName).trim() : user.last_name;
  const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : user.email;
  await pool.execute(
    'UPDATE users SET first_name = ?, last_name = ?, email = ?, otp_code = NULL, otp_expires_at = NULL WHERE id = ?',
    [nextFirst, nextLast, nextEmail, user.id]
  );
  return { ...user, first_name: nextFirst, last_name: nextLast, email: nextEmail };
}

async function setPendingTwoFactorSecret(username, secret) {
  const user = await findByUsername(username);
  if (!user) return null;
  if (dbDriver === 'memory') {
    user.pending_two_factor_secret = secret;
    saveMemoryUsers(memoryUsers);
    return user;
  }
  const pool = getPool();
  await pool.execute('UPDATE users SET pending_two_factor_secret = ? WHERE id = ?', [secret, user.id]);
  return { ...user, pending_two_factor_secret: secret };
}

async function setTwoFactor(username, { enabled, secret }) {
  const user = await findByUsername(username);
  if (!user) return null;
  if (dbDriver === 'memory') {
    user.two_factor_enabled = Boolean(enabled);
    if (enabled) {
      user.two_factor_secret = secret || user.pending_two_factor_secret || user.two_factor_secret;
      user.pending_two_factor_secret = null;
    } else {
      user.two_factor_secret = null;
      user.pending_two_factor_secret = null;
    }
    saveMemoryUsers(memoryUsers);
    return user;
  }

  const pool = getPool();
  const nextEnabled = enabled ? 1 : 0;
  const nextSecret = enabled
    ? secret || user.pending_two_factor_secret || user.two_factor_secret
    : null;
  await pool.execute(
    'UPDATE users SET two_factor_enabled = ?, two_factor_secret = ?, pending_two_factor_secret = NULL WHERE id = ?',
    [nextEnabled, nextSecret, user.id]
  );
  return { ...user, two_factor_enabled: nextEnabled, two_factor_secret: nextSecret };
}

function parseJsonField(val, fallback) {
  if (Array.isArray(val) || (val && typeof val === 'object')) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function maskSecret(val = '') {
  const str = String(val || '');
  if (str.length <= 8) return '••••••••';
  return `${str.slice(0, 4)}••••${str.slice(-4)}`;
}

async function getApiKeys(username) {
  const user = await findByUsername(username);
  if (!user) return [];
  const keys = parseJsonField(user.api_keys, []);
  return keys.map((k) => ({
    id: k.id,
    exchange: k.exchange,
    label: k.label,
    apiKeyMasked: maskSecret(k.apiKey),
    createdAt: k.createdAt,
  }));
}

async function addApiKey(username, { exchange, label, apiKey, apiSecret }) {
  const user = await findByUsername(username);
  if (!user) return null;
  const keys = parseJsonField(user.api_keys, []);
  const entry = {
    id: `KEY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    exchange: String(exchange || 'Binance').trim(),
    label: String(label || 'Main Account').trim(),
    apiKey: String(apiKey || '').trim(),
    apiSecret: String(apiSecret || '').trim(),
    createdAt: new Date().toISOString(),
  };
  keys.unshift(entry);
  if (dbDriver === 'memory') {
    user.api_keys = keys;
    saveMemoryUsers(memoryUsers);
  } else {
    const pool = getPool();
    await pool.execute('UPDATE users SET api_keys = ? WHERE id = ?', [JSON.stringify(keys), user.id]);
  }
  return {
    id: entry.id,
    exchange: entry.exchange,
    label: entry.label,
    apiKeyMasked: maskSecret(entry.apiKey),
    createdAt: entry.createdAt,
  };
}

async function deleteApiKey(username, keyId) {
  const user = await findByUsername(username);
  if (!user) return false;
  const keys = parseJsonField(user.api_keys, []);
  const filtered = keys.filter((k) => k.id !== keyId);
  if (filtered.length === keys.length) return false;
  if (dbDriver === 'memory') {
    user.api_keys = filtered;
    saveMemoryUsers(memoryUsers);
  } else {
    const pool = getPool();
    await pool.execute('UPDATE users SET api_keys = ? WHERE id = ?', [JSON.stringify(filtered), user.id]);
  }
  return true;
}

async function getPayoutAccounts(username) {
  const user = await findByUsername(username);
  if (!user) return { usdtWallet: '', gcashNumber: '', gcashName: '' };
  const p = parseJsonField(user.payout_accounts, {});
  return {
    usdtWallet: p.usdtWallet || '',
    gcashNumber: p.gcashNumber || '',
    gcashName: p.gcashName || '',
  };
}

async function updatePayoutAccounts(username, { usdtWallet, gcashNumber, gcashName }) {
  const user = await findByUsername(username);
  if (!user) return null;
  const current = parseJsonField(user.payout_accounts, {});
  const next = {
    usdtWallet: String(usdtWallet ?? current.usdtWallet ?? '').trim(),
    gcashNumber: String(gcashNumber ?? current.gcashNumber ?? '').trim(),
    gcashName: String(gcashName ?? current.gcashName ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };
  if (dbDriver === 'memory') {
    user.payout_accounts = next;
    user.otp_code = null;
    user.otp_expires_at = null;
    saveMemoryUsers(memoryUsers);
  } else {
    const pool = getPool();
    await pool.execute(
      'UPDATE users SET payout_accounts = ?, otp_code = NULL, otp_expires_at = NULL WHERE id = ?',
      [JSON.stringify(next), user.id]
    );
  }
  return {
    usdtWallet: next.usdtWallet,
    gcashNumber: next.gcashNumber,
    gcashName: next.gcashName,
  };
}

async function ensureMySqlSchemaAndSeeds() {
  if (dbDriver !== 'mysql') return;
  const pool = getPool();
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      username VARCHAR(60) NOT NULL UNIQUE,
      email VARCHAR(191) NOT NULL UNIQUE,
      mobile_number VARCHAR(30) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('super_admin', 'admin', 'user') NOT NULL DEFAULT 'user',
      referral_code VARCHAR(50) NULL UNIQUE,
      referred_by VARCHAR(50) NULL,
      email_verified TINYINT(1) NOT NULL DEFAULT 0,
      otp_code VARCHAR(10) NULL,
      otp_expires_at DATETIME NULL,
      two_factor_enabled TINYINT(1) NOT NULL DEFAULT 0,
      two_factor_secret VARCHAR(128) NULL,
      pending_two_factor_secret VARCHAR(128) NULL,
      api_keys LONGTEXT NULL,
      payout_accounts LONGTEXT NULL,
      status ENUM('pending', 'active', 'suspended') NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [countRows] = await pool.execute('SELECT COUNT(*) AS cnt FROM users');
  if (Number(countRows[0]?.cnt || 0) === 0) {
    for (const u of getSeedUsers()) {
      await pool.execute(
        `INSERT INTO users
          (first_name, last_name, username, email, mobile_number, password_hash, role, referral_code, referred_by, email_verified, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.first_name,
          u.last_name,
          u.username,
          u.email,
          u.mobile_number,
          u.password_hash,
          u.role,
          u.referral_code,
          u.referred_by,
          u.email_verified,
          u.status,
        ]
      );
    }
  }
}

module.exports = {
  findByEmailOrUsername,
  findByEmail,
  findByUsername,
  getAllUsers,
  createUser,
  verifyUserOtp,
  updateOtp,
  updatePassword,
  verifyStoredOtp,
  updateProfile,
  setPendingTwoFactorSecret,
  setTwoFactor,
  getApiKeys,
  addApiKey,
  deleteApiKey,
  getPayoutAccounts,
  updatePayoutAccounts,
  ensureMySqlSchemaAndSeeds,
};

