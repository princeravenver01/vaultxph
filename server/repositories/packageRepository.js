const fs = require('fs');
const path = require('path');
const { dbDriver, getPool } = require('../config/db');
const userRepo = require('./userRepository');

const DEV_PKG_STORE = path.join(__dirname, '..', 'data', 'dev-packages.json');

const DEFAULT_SETTINGS = {
  incrementDays: 5,
  maxEarningPct: 300,
  minWithdrawUsd: 5,
  cryptoWalletAddress: 'TNSXVM4Krrtr2P2kem6CsmQpWoRhnSaD2J',
  phpRate: 58.0,
};

const DEFAULT_PACKAGES = [
  { id: 1, slug: 'trial', name: 'Trial', priceUsd: 50, startingRate: 0.8, maxRate: 0.8, isPopular: false, sortOrder: 1 },
  { id: 2, slug: 'starter', name: 'Starter', priceUsd: 100, startingRate: 0.8, maxRate: 1.0, isPopular: false, sortOrder: 2 },
  { id: 3, slug: 'builder', name: 'Builder', priceUsd: 250, startingRate: 1.0, maxRate: 1.5, isPopular: false, sortOrder: 3 },
  { id: 4, slug: 'trader', name: 'Trader', priceUsd: 500, startingRate: 1.1, maxRate: 1.5, isPopular: false, sortOrder: 4 },
  { id: 5, slug: 'pro', name: 'Pro', priceUsd: 1000, startingRate: 1.2, maxRate: 1.7, isPopular: true, sortOrder: 5 },
  { id: 6, slug: 'elite', name: 'Elite', priceUsd: 2500, startingRate: 1.3, maxRate: 2.0, isPopular: false, sortOrder: 6 },
  { id: 7, slug: 'executive', name: 'Executive', priceUsd: 5000, startingRate: 1.4, maxRate: 2.0, isPopular: false, sortOrder: 7 },
  { id: 8, slug: 'titan', name: 'Titan', priceUsd: 10000, startingRate: 1.5, maxRate: 2.0, isPopular: false, sortOrder: 8 },
  { id: 9, slug: 'imperial', name: 'Imperial', priceUsd: 15000, startingRate: 1.7, maxRate: 2.0, isPopular: false, sortOrder: 9 },
];

const REFERRAL_LEVELS = [
  { level: 1, pct: 10 },
  { level: 2, pct: 5 },
  { level: 3, pct: 3 },
  { level: 4, pct: 1 },
];

function createInitialStore() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    packages: [...DEFAULT_PACKAGES],
    userPackages: [],
    referralBonuses: [],
    referralClicks: {},
    withdrawals: [],
  };
}

function loadDevStore() {
  if (dbDriver !== 'memory') {
    return createInitialStore();
  }
  try {
    if (fs.existsSync(DEV_PKG_STORE)) {
      const parsed = JSON.parse(fs.readFileSync(DEV_PKG_STORE, 'utf8'));
      if (parsed && Array.isArray(parsed.packages)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load dev-packages.json:', err.message);
  }
  const initial = createInitialStore();
  saveDevStore(initial);
  return initial;
}

function saveDevStore(store) {
  if (dbDriver === 'mysql') {
    const pool = getPool();
    if (pool) {
      pool
        .execute(
          `INSERT INTO vaultx_kv_store (store_key, store_value)
           VALUES ('packages_store', ?)
           ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)`,
          [JSON.stringify(store)]
        )
        .catch((err) => console.warn('Could not persist packages_store to MySQL:', err.message));
    }
    return;
  }
  try {
    fs.mkdirSync(path.dirname(DEV_PKG_STORE), { recursive: true });
    fs.writeFileSync(DEV_PKG_STORE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not save dev-packages.json:', err.message);
  }
}

const devStore = loadDevStore();

async function ensureMySqlStore() {
  if (dbDriver !== 'mysql') return;
  const pool = getPool();
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS vaultx_kv_store (
      store_key VARCHAR(80) PRIMARY KEY,
      store_value LONGTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  const [rows] = await pool.execute(
    "SELECT store_value FROM vaultx_kv_store WHERE store_key = 'packages_store' LIMIT 1"
  );
  if (rows[0]?.store_value) {
    try {
      const parsed = JSON.parse(rows[0].store_value);
      if (parsed && Array.isArray(parsed.packages)) {
        Object.assign(devStore, createInitialStore(), parsed);
        return;
      }
    } catch (err) {
      console.warn('Could not parse packages_store from MySQL:', err.message);
    }
  }
  await pool.execute(
    `INSERT INTO vaultx_kv_store (store_key, store_value)
     VALUES ('packages_store', ?)
     ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)`,
    [JSON.stringify(devStore)]
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

function computeProgressionRate(startingRate, maxRate, streakDays, incrementDays) {
  if (maxRate <= startingRate || incrementDays <= 1 || streakDays <= 1) {
    return Number(startingRate.toFixed(3));
  }
  const stepRatio = Math.min(1, (streakDays - 1) / (incrementDays - 1));
  return Number((startingRate + (maxRate - startingRate) * stepRatio).toFixed(3));
}

function applyOne24HourCycle(record) {
  record.daysElapsed += 1;
  record.streakDays += 1;
  // Day 1 (streakDays === 1) earns at startingRate; subsequent un-withdrawn days progress toward maxRate
  record.currentRate = computeProgressionRate(
    record.startingRate,
    record.maxRate,
    record.streakDays,
    record.incrementDays
  );

  const rawProfit = Number(((record.amountUsd * record.currentRate) / 100).toFixed(2));
  const remainingCap = Math.max(
    0,
    Number((record.maxEarningUsd - record.totalEarnedUsd).toFixed(2))
  );
  const credited = Math.min(rawProfit, remainingCap);

  record.totalEarnedUsd = Number((record.totalEarnedUsd + credited).toFixed(2));
  record.availableProfitUsd = Number((record.availableProfitUsd + credited).toFixed(2));

  if (record.totalEarnedUsd >= record.maxEarningUsd) {
    record.status = 'completed';
    record.completedAt = new Date().toISOString();
    record.nextAccrualAt = null;
  }
}

function processDue24HourAccruals() {
  if (!devStore) return false;
  const nowMs = Date.now();
  let changed = false;

  for (const record of devStore.userPackages) {
    if (record.status !== 'active') continue;
    const anchorMs = new Date(record.lastAccrualAt || record.activatedAt || record.createdAt).getTime();
    if (!Number.isFinite(anchorMs)) continue;

    const dueCycles = Math.floor((nowMs - anchorMs) / DAY_MS);
    if (dueCycles <= 0) {
      if (!record.nextAccrualAt) {
        record.nextAccrualAt = new Date(anchorMs + DAY_MS).toISOString();
        changed = true;
      }
      continue;
    }

    let lastMs = anchorMs;
    for (let i = 0; i < dueCycles && record.status === 'active'; i++) {
      applyOne24HourCycle(record);
      lastMs += DAY_MS;
    }
    record.lastAccrualAt = new Date(lastMs).toISOString();
    record.nextAccrualAt = record.status === 'active' ? new Date(lastMs + DAY_MS).toISOString() : null;
    changed = true;
  }

  if (changed) {
    saveDevStore(devStore);
  }
  return changed;
}

async function getCatalogAndSettings() {
      return {
      settings: devStore.settings,
      packages: [...devStore.packages].sort((a, b) => a.sortOrder - b.sortOrder),
    };
  const pool = getPool();
  const [pkgRows] = await pool.execute(
    'SELECT id, slug, name, price_usd AS priceUsd, starting_rate AS startingRate, max_rate AS maxRate, is_popular AS isPopular, sort_order AS sortOrder FROM packages WHERE is_active = 1 ORDER BY sort_order ASC'
  );
  return {
    settings: DEFAULT_SETTINGS,
    packages: pkgRows.length ? pkgRows : DEFAULT_PACKAGES,
  };
}

async function getUserPackages(username) {
      processDue24HourAccruals();
    return devStore.userPackages.filter(
      (p) => p.username.toLowerCase() === String(username || '').toLowerCase()
    );
  const user = await userRepo.findByUsername(username);
  if (!user) return [];
  const pool = getPool();
  const [rows] = await pool.execute(
    'SELECT * FROM user_packages WHERE user_id = ? ORDER BY created_at DESC',
    [user.id]
  );
  return rows;
}

async function distributeOneTimeReferralBonuses(userPackage) {
  // One-time 4-level referral bonus per package activation: 10%, 5%, 3%, 1%
  
  const alreadyAwarded = devStore.referralBonuses.some(
    (b) => b.userPackageUid === userPackage.uid
  );
  if (alreadyAwarded) return [];

  const allUsers = await userRepo.getAllUsers();
  const byUsername = new Map(allUsers.map((u) => [u.username.toLowerCase(), u]));
  const byCode = new Map(
    allUsers.filter((u) => u.referral_code).map((u) => [u.referral_code.toUpperCase(), u])
  );

  const created = [];
  let cursor = byUsername.get(String(userPackage.username || '').toLowerCase());

  for (const tier of REFERRAL_LEVELS) {
    if (!cursor || !cursor.referred_by) break;
    const upline = byCode.get(String(cursor.referred_by).toUpperCase());
    if (!upline) break;

    const bonusUsd = Number(((userPackage.amountUsd * tier.pct) / 100).toFixed(2));
    const entry = {
      id: devStore.referralBonuses.length + 1,
      userPackageUid: userPackage.uid,
      packageName: userPackage.packageName,
      sourceUsername: userPackage.username,
      beneficiaryUsername: upline.username,
      beneficiaryCode: upline.referral_code,
      level: tier.level,
      bonusPct: tier.pct,
      bonusUsd,
      createdAt: new Date().toISOString(),
    };
    devStore.referralBonuses.push(entry);
    created.push(entry);
    cursor = upline;
  }
  return created;
}

async function createPurchase({ username, packageSlug, paymentMethod, paymentReference, receiptImage }) {
  const { settings, packages } = await getCatalogAndSettings();
  const pkg = packages.find((p) => p.slug === packageSlug);
  if (!pkg) {
    throw new Error('Package not found.');
  }

  const isAutoApproved = false; // Manual admin approval for all deposits while testing without payment gateway API
  const feePct = paymentMethod === 'gcash_api' ? 1.1 : 0;
  const feeUsd = Number(((Number(pkg.priceUsd) * feePct) / 100).toFixed(2));
  const totalDueUsd = Number((Number(pkg.priceUsd) + feeUsd).toFixed(2));
  const nowIso = new Date().toISOString();
  const effectiveMaxPct =
    pkg.hasCustomRules && pkg.customMaxEarningPct !== undefined && pkg.customMaxEarningPct !== null
      ? Number(pkg.customMaxEarningPct)
      : Number(settings.maxEarningPct);
  const effectiveMinWd =
    pkg.hasCustomRules && pkg.customMinWithdrawUsd !== undefined && pkg.customMinWithdrawUsd !== null
      ? Number(pkg.customMinWithdrawUsd)
      : Number(settings.minWithdrawUsd);
  const maxEarningUsd = Number(((pkg.priceUsd * effectiveMaxPct) / 100).toFixed(2));

  const effectiveIncrementDays =
    pkg.incrementDays !== undefined && pkg.incrementDays !== null
      ? Number(pkg.incrementDays)
      : Number(settings.incrementDays || 5);

  // Immutable snapshot of package terms at purchase time
  const record = {
    uid: generateNextPackageId(),
    username,
    packageSlug: pkg.slug,
    packageName: pkg.name,
    amountUsd: Number(pkg.priceUsd),
    startingRate: Number(pkg.startingRate),
    maxRate: Number(pkg.maxRate),
    incrementDays: effectiveIncrementDays,
    maxEarningPct: effectiveMaxPct,
    maxEarningUsd,
    minWithdrawUsd: effectiveMinWd,
    currentRate: Number(pkg.startingRate),
    streakDays: 0,
    daysElapsed: 0,
    totalEarnedUsd: 0,
    availableProfitUsd: 0,
    paymentMethod,
    paymentReference: paymentReference || `TEST-${Date.now().toString().slice(-6)}`,
    feePct,
    feeUsd,
    totalDueUsd,
    receiptImage: receiptImage || null,
    status: isAutoApproved ? 'active' : 'pending_approval',
    activatedAt: isAutoApproved ? nowIso : null,
    lastAccrualAt: isAutoApproved ? nowIso : null,
    nextAccrualAt: isAutoApproved ? new Date(Date.now() + DAY_MS).toISOString() : null,
    completedAt: null,
    createdAt: nowIso,
  };

      devStore.userPackages.unshift(record);
    if (isAutoApproved) {
      await distributeOneTimeReferralBonuses(record);
    }
    saveDevStore(devStore);
    return record;

  return record;
}

async function approvePendingPackage(uid) {
  
  const record = devStore.userPackages.find((p) => p.uid === uid);
  if (!record || record.status !== 'pending_approval') return null;

  const nowMs = Date.now();
  record.status = 'active';
  record.activatedAt = new Date(nowMs).toISOString();
  record.lastAccrualAt = record.activatedAt;
  record.nextAccrualAt = new Date(nowMs + DAY_MS).toISOString();
  record.daysElapsed = 0;
  record.streakDays = 0;
  record.currentRate = record.startingRate;
  record.totalEarnedUsd = 0;
  record.availableProfitUsd = 0;

  await distributeOneTimeReferralBonuses(record);
  saveDevStore(devStore);
  return record;
}

async function getAdminDeposits(statusFilter = 'all') {
  
  const items = [...devStore.userPackages].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  if (!statusFilter || statusFilter === 'all') return items;
  return items.filter((p) => p.status === statusFilter);
}

async function rejectPendingPackage(uid, reason = 'Invalid or unverified payment proof.') {
  
  const record = devStore.userPackages.find((p) => p.uid === uid);
  if (!record || record.status !== 'pending_approval') return null;
  record.status = 'rejected';
  record.rejectionReason = String(reason || 'Invalid payment proof.');
  record.rejectedAt = new Date().toISOString();
  saveDevStore(devStore);
  return record;
}

async function simulateNextDay(uid) {
  
  const record = devStore.userPackages.find((p) => p.uid === uid);
  if (!record || record.status !== 'active') return null;

  applyOne24HourCycle(record);
  const nowMs = Date.now();
  record.lastAccrualAt = new Date(nowMs).toISOString();
  record.nextAccrualAt = record.status === 'active' ? new Date(nowMs + DAY_MS).toISOString() : null;

  saveDevStore(devStore);
  return record;
}

function generateNextPackageId() {
  let maxNum = 0;
  for (const p of devStore.userPackages || []) {
    const match = /^PCVLT-A-(\d+)$/i.exec(String(p.uid || '').trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `PCVLT-A-${String(maxNum + 1).padStart(7, '0')}`;
}

async function resolveConfiguredPayout(username, payoutMethod) {
  const method = String(payoutMethod || '').trim();
  if (method !== 'USDT TRC20' && method !== 'GCash') {
    return {
      ok: false,
      message: 'Withdrawals are strictly limited to USDT TRC20 or GCash.',
    };
  }
  const accounts = await userRepo.getPayoutAccounts(username);
  if (method === 'USDT TRC20') {
    if (!accounts.usdtWallet) {
      return {
        ok: false,
        message: 'Please configure your USDT (TRC20) receiving wallet in Account Settings before withdrawing.',
      };
    }
    return { ok: true, method, account: accounts.usdtWallet };
  }
  if (!accounts.gcashNumber) {
    return {
      ok: false,
      message: 'Please configure your GCash receiving account in Account Settings before withdrawing.',
    };
  }
  const formatted = accounts.gcashName
    ? `${accounts.gcashNumber} (${accounts.gcashName})`
    : accounts.gcashNumber;
  return { ok: true, method, account: formatted };
}

async function withdrawPackageProfit(uid, { payoutMethod = 'USDT TRC20', otp = '' } = {}) {
  
  const record = devStore.userPackages.find((p) => p.uid === uid);
  if (!record) return { ok: false, message: 'Package not found.' };

  if (!String(otp || '').trim()) {
    return { ok: false, message: 'Email OTP verification is required before withdrawing.' };
  }
  const otpCheck = await userRepo.verifyStoredOtp(record.username, otp);
  if (!otpCheck.ok) {
    return {
      ok: false,
      message: otpCheck.reason === 'expired'
        ? 'Email OTP has expired. Please request a new code.'
        : 'Invalid Email OTP code.',
    };
  }

  const payout = await resolveConfiguredPayout(record.username, payoutMethod);
  if (!payout.ok) return payout;

  const minWithdraw =
    record.minWithdrawUsd !== undefined ? Number(record.minWithdrawUsd) : devStore.settings.minWithdrawUsd || 5;
  if (record.availableProfitUsd < minWithdraw) {
    return {
      ok: false,
      message: `Minimum withdrawal is $${minWithdraw.toFixed(2)}. Available: $${record.availableProfitUsd.toFixed(2)}.`,
    };
  }

  const withdrawn = record.availableProfitUsd;
  const previousRate = record.currentRate;
  record.availableProfitUsd = 0;

  // Withdrawal resets daily interest progression back to starting rate for the next 24h cycle
  if (record.status === 'active') {
    record.streakDays = 0;
    record.currentRate = record.startingRate;
  }

  if (!Array.isArray(devStore.withdrawals)) {
    devStore.withdrawals = [];
  }
  const phpRate = Number(devStore.settings.phpRate || 58);
  const feePhp = payout.method === 'GCash' ? 6 : 0;
  const grossPhp = Number((withdrawn * phpRate).toFixed(2));
  const netPhp = payout.method === 'GCash' ? Math.max(0, Number((grossPhp - feePhp).toFixed(2))) : null;

  const entry = {
    id: `WD-${Date.now().toString().slice(-6)}`,
    username: record.username,
    packageUid: record.uid,
    packageName: record.packageName,
    amountUsd: withdrawn,
    payoutMethod: payout.method,
    payoutAccount: payout.account,
    feePhp,
    netPhp,
    phpRate,
    status: 'pending_approval',
    previousRate,
    resetRate: record.currentRate,
    createdAt: new Date().toISOString(),
  };
  devStore.withdrawals.unshift(entry);

  await userRepo.updateOtp(otpCheck.user.email, null, null);
  saveDevStore(devStore);
  return { ok: true, withdrawn, item: entry, record };
}

async function getAdminWithdrawals(statusFilter = 'all') {
  
  const items = [...(devStore.withdrawals || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  if (!statusFilter || statusFilter === 'all') return items;
  return items.filter((w) => (w.status || 'completed') === statusFilter);
}

async function approveWithdrawal(id) {
  
  const item = (devStore.withdrawals || []).find((w) => w.id === id);
  if (!item || (item.status && item.status !== 'pending_approval')) return null;
  item.status = 'completed';
  item.approvedAt = new Date().toISOString();
  saveDevStore(devStore);
  return item;
}

async function rejectWithdrawal(id, reason = '') {
  
  const item = (devStore.withdrawals || []).find((w) => w.id === id);
  if (!item || (item.status && item.status !== 'pending_approval')) return null;
  item.status = 'rejected';
  item.rejectedAt = new Date().toISOString();
  item.rejectionReason = reason || 'Rejected by Admin';

  // Refund package availableProfitUsd if this was a package withdrawal
  if (item.type !== 'referral' && item.packageUid) {
    const pkg = devStore.userPackages.find((p) => p.uid === item.packageUid);
    if (pkg) {
      pkg.availableProfitUsd = Number((Number(pkg.availableProfitUsd || 0) + Number(item.amountUsd || 0)).toFixed(2));
    }
  }

  saveDevStore(devStore);
  return item;
}

async function updatePlatformSettings({
  incrementDays,
  maxEarningPct,
  minWithdrawUsd,
  cryptoWalletAddress,
  phpRate,
}) {
  
  if (incrementDays !== undefined) devStore.settings.incrementDays = Math.max(1, Number(incrementDays));
  if (maxEarningPct !== undefined) devStore.settings.maxEarningPct = Math.max(100, Number(maxEarningPct));
  if (minWithdrawUsd !== undefined) devStore.settings.minWithdrawUsd = Math.max(0, Number(minWithdrawUsd));
  if (cryptoWalletAddress !== undefined && String(cryptoWalletAddress).trim()) {
    devStore.settings.cryptoWalletAddress = String(cryptoWalletAddress).trim();
  }
  if (phpRate !== undefined) devStore.settings.phpRate = Math.max(1, Number(phpRate));
  saveDevStore(devStore);
  return devStore.settings;
}

async function createCatalogPackage({
  name,
  priceUsd,
  startingRate,
  maxRate,
  incrementDays,
  isPopular,
  sortOrder,
  hasCustomRules,
  customMinWithdrawUsd,
  customMaxEarningPct,
}) {
  
  const slug = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug || devStore.packages.some((p) => p.slug === slug)) {
    throw new Error('A package with this name already exists.');
  }

  const nextId = devStore.packages.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
  const useCustom = Boolean(hasCustomRules);
  const newPkg = {
    id: nextId,
    slug,
    name: String(name).trim(),
    priceUsd: Number(priceUsd),
    startingRate: Number(startingRate),
    maxRate: Number(maxRate),
    incrementDays: Math.max(1, Number(incrementDays ?? devStore.settings.incrementDays ?? 5)),
    isPopular: Boolean(isPopular),
    sortOrder: Number(sortOrder || devStore.packages.length + 1),
    hasCustomRules: useCustom,
    customMinWithdrawUsd: useCustom ? Number(customMinWithdrawUsd ?? devStore.settings.minWithdrawUsd) : null,
    customMaxEarningPct: useCustom ? Number(customMaxEarningPct ?? devStore.settings.maxEarningPct) : null,
  };
  devStore.packages.push(newPkg);
  saveDevStore(devStore);
  return newPkg;
}

async function updateCatalogPackage(
  slug,
  {
    name,
    priceUsd,
    startingRate,
    maxRate,
    incrementDays,
    isPopular,
    sortOrder,
    hasCustomRules,
    customMinWithdrawUsd,
    customMaxEarningPct,
  }
) {
  
  const pkg = devStore.packages.find((p) => p.slug === slug);
  if (!pkg) return null;

  if (name !== undefined && String(name).trim()) pkg.name = String(name).trim();
  if (priceUsd !== undefined) pkg.priceUsd = Number(priceUsd);
  if (startingRate !== undefined) pkg.startingRate = Number(startingRate);
  if (maxRate !== undefined) pkg.maxRate = Number(maxRate);
  if (incrementDays !== undefined) pkg.incrementDays = Math.max(1, Number(incrementDays));
  if (isPopular !== undefined) pkg.isPopular = Boolean(isPopular);
  if (sortOrder !== undefined) pkg.sortOrder = Number(sortOrder);
  if (hasCustomRules !== undefined) {
    pkg.hasCustomRules = Boolean(hasCustomRules);
    if (pkg.hasCustomRules) {
      pkg.customMinWithdrawUsd = Number(customMinWithdrawUsd ?? devStore.settings.minWithdrawUsd);
      pkg.customMaxEarningPct = Number(customMaxEarningPct ?? devStore.settings.maxEarningPct);
    } else {
      pkg.customMinWithdrawUsd = null;
      pkg.customMaxEarningPct = null;
    }
  }

  saveDevStore(devStore);
  return pkg;
}

async function deleteCatalogPackage(slug) {
  
  const idx = devStore.packages.findIndex((p) => p.slug === slug);
  if (idx === -1) return false;
  devStore.packages.splice(idx, 1);
  saveDevStore(devStore);
  return true;
}

async function getUserWithdrawals(username) {
  
  if (!Array.isArray(devStore.withdrawals)) return [];
  return devStore.withdrawals.filter(
    (w) => w.username.toLowerCase() === String(username || '').toLowerCase()
  );
}

async function getUserTransactions(username) {
  const uname = String(username || '').toLowerCase();
  const pkgs = await getUserPackages(username);
  const wds = await getUserWithdrawals(username);

  const depositRows = pkgs.map((p) => ({
    id: p.uid,
    type: 'deposit',
    title: `${p.packageName} Package Activation`,
    channel: p.paymentMethod === 'gcash_api' ? 'GCash API' : 'USDT TRC20',
    reference: p.paymentReference || p.uid,
    amountUsd: Number(p.amountUsd || 0),
    status: p.status,
    createdAt: p.createdAt,
  }));

  const withdrawalRows = wds.map((w) => ({
    id: w.id,
    type: 'withdrawal',
    title:
      w.type === 'referral'
        ? 'Referral Network Withdrawal'
        : `${w.packageName} Profit Withdrawal`,
    channel: w.payoutMethod || 'USDT TRC20',
    reference: w.payoutAccount || 'Default Wallet',
    amountUsd: Number(w.amountUsd || 0),
    status: w.status || 'completed',
    createdAt: w.createdAt,
  }));

  const items = [...depositRows, ...withdrawalRows].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const totalDepositedUsd = Number(
    depositRows
      .filter((d) => d.status === 'active' || d.status === 'completed')
      .reduce((s, d) => s + d.amountUsd, 0)
      .toFixed(2)
  );
  const totalWithdrawnUsd = Number(
    withdrawalRows
      .filter((w) => w.status === 'completed' || w.status === 'paid')
      .reduce((s, w) => s + w.amountUsd, 0)
      .toFixed(2)
  );
  const pendingCount =
    depositRows.filter((d) => d.status === 'pending_approval').length +
    withdrawalRows.filter((w) => w.status === 'pending_approval').length;

  return {
    totalDepositedUsd,
    totalWithdrawnUsd,
    pendingCount,
    items,
  };
}

async function withdrawReferralEarnings(
  username,
  { payoutMethod = 'USDT TRC20', otp = '' } = {}
) {
  
  if (!String(otp || '').trim()) {
    return { ok: false, message: 'Email OTP verification is required before withdrawing.' };
  }
  const otpCheck = await userRepo.verifyStoredOtp(username, otp);
  if (!otpCheck.ok) {
    return {
      ok: false,
      message: otpCheck.reason === 'expired'
        ? 'Email OTP has expired. Please request a new code.'
        : 'Invalid Email OTP code.',
    };
  }

  const payout = await resolveConfiguredPayout(username, payoutMethod);
  if (!payout.ok) return payout;

  const net = await getReferralNetwork(username);
  const minWithdraw = devStore.settings.minWithdrawUsd || 5;
  if (net.withdrawableReferralUsd < minWithdraw) {
    return {
      ok: false,
      message: `Minimum withdrawal is $${minWithdraw.toFixed(2)}. Available referral earnings: $${net.withdrawableReferralUsd.toFixed(2)}.`,
    };
  }

  if (!Array.isArray(devStore.withdrawals)) {
    devStore.withdrawals = [];
  }

  const phpRate = Number(devStore.settings.phpRate || 58);
  const feePhp = payout.method === 'GCash' ? 6 : 0;
  const grossPhp = Number((net.withdrawableReferralUsd * phpRate).toFixed(2));
  const netPhp = payout.method === 'GCash' ? Math.max(0, Number((grossPhp - feePhp).toFixed(2))) : null;

  const entry = {
    id: `WD-REF-${Date.now().toString().slice(-6)}`,
    type: 'referral',
    username,
    packageUid: 'REF-BONUS',
    packageName: 'Referral Network',
    amountUsd: net.withdrawableReferralUsd,
    payoutMethod: payout.method,
    payoutAccount: payout.account,
    feePhp,
    netPhp,
    phpRate,
    status: 'pending_approval',
    previousRate: 0,
    resetRate: 0,
    createdAt: new Date().toISOString(),
  };

  devStore.withdrawals.unshift(entry);
  await userRepo.updateOtp(otpCheck.user.email, null, null);
  saveDevStore(devStore);
  return { ok: true, withdrawn: entry.amountUsd, item: entry };
}

async function getPortfolioSummary(username) {
  const { settings } = await getCatalogAndSettings();
  const items = await getUserPackages(username);

  const legacyBalanceUsd = Number(
    items
      .filter((p) => p.status === 'active')
      .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0)
      .toFixed(2)
  );

  const tradingRewardsUsd = Number(
    items.reduce((sum, p) => sum + Number(p.totalEarnedUsd || 0), 0).toFixed(2)
  );

  const verifiedAvailableUsd = Number(
    items.reduce((sum, p) => sum + Number(p.availableProfitUsd || 0), 0).toFixed(2)
  );

  const networkBonusUsd =
    true ? Number(
          devStore.referralBonuses
            .filter(
              (b) =>
                b.beneficiaryUsername &&
                b.beneficiaryUsername.toLowerCase() === String(username || '').toLowerCase()
            )
            .reduce((sum, b) => sum + Number(b.bonusUsd || 0), 0)
            .toFixed(2)
        )
      : 0;

  const totalEarnedUsd = Number((tradingRewardsUsd + networkBonusUsd).toFixed(2));

  return {
    legacyBalanceUsd,
    tradingRewardsUsd,
    networkBonusUsd,
    totalEarnedUsd,
    verifiedAvailableUsd,
    minWithdrawUsd: settings.minWithdrawUsd || 5,
    packages: items,
  };
}

async function recordReferralClick(code) {
  if (!code) return 0;
  const key = String(code).trim().toUpperCase();
  if (!devStore.referralClicks) devStore.referralClicks = {};
  devStore.referralClicks[key] = (devStore.referralClicks[key] || 0) + 1;
  saveDevStore(devStore);
  return devStore.referralClicks[key];
}

async function getReferralNetwork(username) {
  const allUsers = await userRepo.getAllUsers();
  const me = allUsers.find(
    (u) => u.username.toLowerCase() === String(username || '').toLowerCase()
  );

  if (!me) {
    return {
      referralCode: '',
      status: 'Active Member',
      directInvites: 0,
      teamSize: 0,
      weeklyGrowth: 0,
      monthlyGrowth: 0,
      linkClicks: 0,
      registrations: 0,
      conversionRate: 0,
      totalBonusUsd: 0,
      levels: [
        { level: 1, pct: 10, count: 0 },
        { level: 2, pct: 5, count: 0 },
        { level: 3, pct: 3, count: 0 },
        { level: 4, pct: 1, count: 0 },
      ],
      feed: [],
    };
  }

  const myCode = String(me.referral_code || '').toUpperCase();
  const childrenByCode = new Map();
  for (const u of allUsers) {
    if (!u.referred_by) continue;
    const parentCode = String(u.referred_by).toUpperCase();
    if (!childrenByCode.has(parentCode)) childrenByCode.set(parentCode, []);
    childrenByCode.get(parentCode).push(u);
  }

  // BFS up to 4 levels
  const levelUsers = { 1: [], 2: [], 3: [], 4: [] };
  let frontier = [myCode];
  for (let lvl = 1; lvl <= 4; lvl++) {
    const nextFrontier = [];
    for (const code of frontier) {
      const kids = childrenByCode.get(code) || [];
      for (const kid of kids) {
        levelUsers[lvl].push(kid);
        if (kid.referral_code) nextFrontier.push(String(kid.referral_code).toUpperCase());
      }
    }
    frontier = nextFrontier;
  }

  const allTeam = [...levelUsers[1], ...levelUsers[2], ...levelUsers[3], ...levelUsers[4]];
  const now = Date.now();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const monthMs = 30 * 24 * 60 * 60 * 1000;

  const weeklyGrowth = allTeam.filter(
    (u) => u.created_at && now - new Date(u.created_at).getTime() <= weekMs
  ).length;
  const monthlyGrowth = allTeam.filter(
    (u) => u.created_at && now - new Date(u.created_at).getTime() <= monthMs
  ).length;

  const directInvites = levelUsers[1].length;
  const teamSize = allTeam.length;
  const linkClicks =
    devStore.referralClicks ? devStore.referralClicks[myCode] || 0 : 0;
  const conversionRate =
    linkClicks > 0 ? Number(((directInvites / linkClicks) * 100).toFixed(1)) : 0;

  const myBonuses =
    true ? devStore.referralBonuses.filter(
          (b) =>
            b.beneficiaryUsername &&
            b.beneficiaryUsername.toLowerCase() === me.username.toLowerCase()
        )
      : [];

  const totalBonusUsd = Number(
    myBonuses.reduce((sum, b) => sum + Number(b.bonusUsd || 0), 0).toFixed(2)
  );

  const referralWithdrawals =
    Array.isArray(devStore.withdrawals)
      ? devStore.withdrawals.filter(
          (w) =>
            w.type === 'referral' &&
            w.status !== 'rejected' &&
            String(w.username || '').toLowerCase() === me.username.toLowerCase()
        )
      : [];

  const totalWithdrawnReferralUsd = Number(
    referralWithdrawals.reduce((sum, w) => sum + Number(w.amountUsd || 0), 0).toFixed(2)
  );
  const withdrawableReferralUsd = Math.max(
    0,
    Number((totalBonusUsd - totalWithdrawnReferralUsd).toFixed(2))
  );

  // Merge bonus credits and team join events into live feed
  const bonusEvents = myBonuses.map((b) => ({
    id: `bonus-${b.id}`,
    title: b.level === 1 ? 'Direct Referral Bonus' : `Team Bonus — Level ${b.level}`,
    badge: `L${b.level} ${b.bonusPct}%`,
    subtitle: `${b.sourceUsername} activated ${b.packageName}`,
    amountUsd: b.bonusUsd,
    createdAt: b.createdAt,
    isDirect: b.level === 1,
  }));

  const joinEvents = [];
  for (let lvl = 1; lvl <= 4; lvl++) {
    const pct = REFERRAL_LEVELS[lvl - 1].pct;
    for (const u of levelUsers[lvl]) {
      joinEvents.push({
        id: `join-${lvl}-${u.id}`,
        title: lvl === 1 ? 'Direct Referral Joined' : `Team Member — Level ${lvl}`,
        badge: `L${lvl} ${pct}%`,
        subtitle: `Member joined your network: ${u.username}`,
        amountUsd: 0,
        createdAt: u.created_at || new Date().toISOString(),
        isDirect: lvl === 1,
      });
    }
  }

  const feed = [...bonusEvents, ...joinEvents]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20);

  const activePackageUsers = new Set(
    true ? devStore.userPackages
          .filter((p) => p.status === 'active' || p.status === 'completed')
          .map((p) => String(p.username || '').toLowerCase())
      : []
  );

  const mapMember = (u) => ({
    username: u.username,
    referralCode: u.referral_code || 'N/A',
    isActivated: activePackageUsers.has(u.username.toLowerCase()),
    joinedAt: u.created_at || new Date().toISOString(),
  });

  return {
    referralCode: me.referral_code || '',
    status: me.status === 'active' ? 'Active Member' : 'Pending',
    directInvites,
    teamSize,
    weeklyGrowth,
    monthlyGrowth,
    linkClicks,
    registrations: directInvites,
    conversionRate,
    totalBonusUsd,
    withdrawableReferralUsd,
    totalWithdrawnReferralUsd,
    levels: [
      { level: 1, pct: 10, count: levelUsers[1].length, earnedUsd: Number(myBonuses.filter((b) => b.level === 1).reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)), members: levelUsers[1].map(mapMember) },
      { level: 2, pct: 5, count: levelUsers[2].length, earnedUsd: Number(myBonuses.filter((b) => b.level === 2).reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)), members: levelUsers[2].map(mapMember) },
      { level: 3, pct: 3, count: levelUsers[3].length, earnedUsd: Number(myBonuses.filter((b) => b.level === 3).reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)), members: levelUsers[3].map(mapMember) },
      { level: 4, pct: 1, count: levelUsers[4].length, earnedUsd: Number(myBonuses.filter((b) => b.level === 4).reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)), members: levelUsers[4].map(mapMember) },
    ],
    feed,
  };
}

const LEADERSHIP_RANKS = [
  { id: 'bronze', name: 'Bronze Leader', gsvTarget: 10000, monthlyRewardUsd: 250 },
  { id: 'silver', name: 'Silver Leader', gsvTarget: 25000, monthlyRewardUsd: 750 },
  { id: 'gold', name: 'Gold Leader', gsvTarget: 50000, monthlyRewardUsd: 1800 },
  { id: 'platinum', name: 'Platinum Leader', gsvTarget: 100000, monthlyRewardUsd: 4000 },
  { id: 'diamond', name: 'Diamond Leader', gsvTarget: 250000, monthlyRewardUsd: 10000 },
  { id: 'crown', name: 'Crown Ambassador', gsvTarget: 500000, monthlyRewardUsd: 25000 },
];

async function getLeadershipJourney(username) {
  const network = await getReferralNetwork(username);
  const allUsers = await userRepo.getAllUsers();
  const me = allUsers.find(
    (u) => u.username.toLowerCase() === String(username || '').toLowerCase()
  );

  // Collect 4-level downline usernames to compute real Group Sales Volume (GSV)
  let gsvUsd = 0;
  if (me) {
    const myCode = String(me.referral_code || '').toUpperCase();
    const childrenByCode = new Map();
    for (const u of allUsers) {
      if (!u.referred_by) continue;
      const pCode = String(u.referred_by).toUpperCase();
      if (!childrenByCode.has(pCode)) childrenByCode.set(pCode, []);
      childrenByCode.get(pCode).push(u);
    }

    const downlineUsernames = new Set();
    let frontier = [myCode];
    for (let lvl = 1; lvl <= 4; lvl++) {
      const next = [];
      for (const code of frontier) {
        for (const kid of childrenByCode.get(code) || []) {
          downlineUsernames.add(kid.username.toLowerCase());
          if (kid.referral_code) next.push(String(kid.referral_code).toUpperCase());
        }
      }
      frontier = next;
    }

    gsvUsd = Number(
      devStore.userPackages
        .filter(
          (p) =>
            downlineUsernames.has(String(p.username || '').toLowerCase()) &&
            (p.status === 'active' || p.status === 'completed')
        )
        .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0)
        .toFixed(2)
    );
  }

  let achievedRank = null;
  for (const r of LEADERSHIP_RANKS) {
    if (gsvUsd >= r.gsvTarget) achievedRank = r;
  }

  const nextRank =
    LEADERSHIP_RANKS.find((r) => gsvUsd < r.gsvTarget) ||
    LEADERSHIP_RANKS[LEADERSHIP_RANKS.length - 1];

  const targetGsv = nextRank.gsvTarget;
  const progressPct = Math.min(100, Number(((gsvUsd / targetGsv) * 100).toFixed(1)));
  const remainingGsv = Math.max(0, Number((targetGsv - gsvUsd).toFixed(2)));
  const projectedMonthlyUsd = achievedRank ? achievedRank.monthlyRewardUsd : 0;

  const timeline = [];
  if (achievedRank) {
    timeline.push({
      date: 'Current',
      title: `${achievedRank.name} — Achieved`,
      active: true,
    });
  }
  if (gsvUsd > 0) {
    timeline.push({
      date: 'Live',
      title: `Group Sales Volume reached $${gsvUsd.toLocaleString()}`,
      active: !achievedRank,
    });
  }
  if (network.teamSize > 0) {
    timeline.push({
      date: 'Network',
      title: `${network.teamSize} team ${network.teamSize === 1 ? 'member' : 'members'} in organization`,
      active: false,
    });
  }
  timeline.push({
    date: me?.created_at
      ? new Date(me.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : 'Member',
    title: 'Joined VAULTX PH',
    active: timeline.length === 0,
  });

  return {
    gsvUsd,
    currentRankName: achievedRank ? achievedRank.name : 'Bronze Leader (In Progress)',
    achievedRankId: achievedRank ? achievedRank.id : null,
    nextRank,
    progressPct,
    remainingGsv,
    projectedMonthlyUsd,
    lifetimeLeadershipUsd: projectedMonthlyUsd,
    ranks: LEADERSHIP_RANKS,
    timeline,
  };
}

async function getAchievements(username) {
  const [network, leadership, portfolio, withdrawals, allUsers] = await Promise.all([
    getReferralNetwork(username),
    getLeadershipJourney(username),
    getPortfolioSummary(username),
    getUserWithdrawals(username),
    userRepo.getAllUsers(),
  ]);

  const me = allUsers.find(
    (u) => u.username.toLowerCase() === String(username || '').toLowerCase()
  );

  const hasProfile = Boolean(me && me.first_name && me.last_name && me.mobile_number && me.email);
  const hasShared = network.linkClicks > 0 || network.directInvites > 0;
  const hasFirstInvite = network.directInvites >= 1;
  const activeOrDonePkgs = portfolio.packages.filter(
    (p) => p.status === 'active' || p.status === 'completed'
  );
  const hasActivated = activeOrDonePkgs.length >= 1;
  const hasBuilder5 = network.directInvites >= 5;

  const journeySteps = [
    {
      id: 'registered',
      title: 'Registered',
      desc: 'Create your VaultX PH account',
      badge: 'Welcome Explorer',
      unlocked: Boolean(me),
    },
    {
      id: 'profile',
      title: 'Complete Your Profile',
      desc: 'Verify your name, username, email, and mobile',
      badge: 'Profile Builder',
      unlocked: hasProfile,
    },
    {
      id: 'share',
      title: 'Share Your Referral Link',
      desc: 'Copy or share your unique invite link',
      badge: 'Community Starter',
      unlocked: hasShared,
      actionTab: 'referrals',
      actionLabel: 'Share Link',
    },
    {
      id: 'first_invite',
      title: 'Invite Your First Member',
      desc: 'Bring someone into the VaultX ecosystem',
      badge: 'Network Builder',
      unlocked: hasFirstInvite,
      actionTab: 'referrals',
      actionLabel: 'Invite Member',
    },
    {
      id: 'activate',
      title: 'Activate Account',
      desc: 'Choose a package and activate your VaultX account',
      badge: 'Activated',
      unlocked: hasActivated,
      actionTab: 'packages',
      actionLabel: 'Activate Package',
    },
    {
      id: 'builder5',
      title: 'Unlock Builder Achievement',
      desc: 'Complete 5 direct invites to earn Builder status',
      badge: 'Builder',
      unlocked: hasBuilder5,
      actionTab: 'referrals',
      actionLabel: 'Grow Network',
    },
  ];

  const series = [
    {
      id: 'getting_started',
      label: 'Getting Started',
      items: [
        { id: 'first_deposit', title: 'First Deposit', desc: 'Activate your first VaultX package', unlocked: hasActivated },
        { id: 'multi_pkg', title: 'Multi-Package Holder', desc: 'Hold 2 or more active packages', unlocked: activeOrDonePkgs.length >= 2 },
        { id: 'first_wd', title: 'First Withdrawal', desc: 'Process your first package withdrawal', unlocked: withdrawals.length >= 1 },
      ],
    },
    {
      id: 'builder',
      label: 'Builder Series',
      items: [
        { id: 's_first_invite', title: 'First Invite', desc: 'Invite 1 direct member to VaultX', unlocked: network.directInvites >= 1 },
        { id: 's_builder', title: 'Builder', desc: 'Reach 5 direct invites', unlocked: network.directInvites >= 5 },
        { id: 's_team', title: 'Team Builder', desc: 'Reach 25 team members', unlocked: network.teamSize >= 25 },
        { id: 's_network', title: 'Network Builder', desc: 'Reach 100 team members', unlocked: network.teamSize >= 100 },
      ],
    },
    {
      id: 'leadership',
      label: 'Leadership Series',
      items: LEADERSHIP_RANKS.map((r) => ({
        id: `rank_${r.id}`,
        title: r.name,
        desc: `Reach $${r.gsvTarget.toLocaleString()} GSV`,
        unlocked: leadership.gsvUsd >= r.gsvTarget,
      })),
    },
    {
      id: 'elite',
      label: 'Elite Series',
      items: [
        { id: 'e_10k', title: '$10K Rewards', desc: '$10,000 lifetime rewards earned', unlocked: portfolio.totalEarnedUsd >= 10000 },
        { id: 'e_50k', title: '$50K Rewards', desc: '$50,000 lifetime rewards earned', unlocked: portfolio.totalEarnedUsd >= 50000 },
        { id: 'e_100k', title: '$100K Rewards', desc: '$100,000 lifetime rewards earned', unlocked: portfolio.totalEarnedUsd >= 100000 },
        { id: 'e_500k', title: '$500K Rewards', desc: '$500,000 lifetime rewards earned', unlocked: portfolio.totalEarnedUsd >= 500000 },
        { id: 'e_1m', title: '$1M Rewards', desc: '$1,000,000 lifetime rewards earned', unlocked: portfolio.totalEarnedUsd >= 1000000 },
      ],
    },
  ];

  const allSeriesItems = series.flatMap((s) => s.items);
  const unlockedCount = allSeriesItems.filter((i) => i.unlocked).length;
  const totalCount = allSeriesItems.length;
  const completionPct = Math.round((unlockedCount / Math.max(1, totalCount)) * 100);
  const journeyPct = Math.round(
    (journeySteps.filter((s) => s.unlocked).length / journeySteps.length) * 100
  );

  return {
    unlockedCount,
    totalCount,
    completionPct,
    journeyPct,
    journeySteps,
    series,
  };
}

async function getNetworkTree(username) {
  const allUsers = await userRepo.getAllUsers();
  const me = allUsers.find(
    (u) => u.username.toLowerCase() === String(username || '').toLowerCase()
  );

  if (!me) {
    return null;
  }

  const activePackageUsers = new Set(
    true ? devStore.userPackages
          .filter((p) => p.status === 'active' || p.status === 'completed')
          .map((p) => String(p.username || '').toLowerCase())
      : []
  );

  const childrenByCode = new Map();
  for (const u of allUsers) {
    if (!u.referred_by) continue;
    const parentCode = String(u.referred_by).toUpperCase();
    if (!childrenByCode.has(parentCode)) childrenByCode.set(parentCode, []);
    childrenByCode.get(parentCode).push(u);
  }

  function buildNode(user, level) {
    const code = String(user.referral_code || '').toUpperCase();
    const rawKids = level < 4 ? childrenByCode.get(code) || [] : [];
    return {
      username: user.username,
      referralCode: user.referral_code || 'N/A',
      level,
      isActivated: activePackageUsers.has(user.username.toLowerCase()),
      children: rawKids.map((k) => buildNode(k, level + 1)),
    };
  }

  return buildNode(me, 0);
}

async function getEcosystemOverview() {
  const allUsers = await userRepo.getAllUsers();
  const userPkgs = true ? devStore.userPackages : [];
  const bonuses = true ? devStore.referralBonuses : [];

  const totalMembers = allUsers.length;
  const activePackages = userPkgs.filter((p) => p.status === 'active' || p.status === 'completed');
  const totalVolumeUsd = Number(
    activePackages.reduce((s, p) => s + Number(p.amountUsd || 0), 0).toFixed(2)
  );
  const totalTradingPaid = activePackages.reduce((s, p) => s + Number(p.totalEarnedUsd || 0), 0);
  const totalBonusesPaid = bonuses.reduce((s, b) => s + Number(b.bonusUsd || 0), 0);
  const totalRewardsUsd = Number((totalTradingPaid + totalBonusesPaid).toFixed(2));

  // Top Earners
  const earnerRows = allUsers.map((u) => {
    const uname = u.username.toLowerCase();
    const trading = userPkgs
      .filter((p) => String(p.username || '').toLowerCase() === uname)
      .reduce((s, p) => s + Number(p.totalEarnedUsd || 0), 0);
    const ref = bonuses
      .filter((b) => String(b.beneficiaryUsername || '').toLowerCase() === uname)
      .reduce((s, b) => s + Number(b.bonusUsd || 0), 0);
    return {
      username: u.username,
      referralCode: u.referral_code || 'N/A',
      earnedUsd: Number((trading + ref).toFixed(2)),
    };
  });
  const topEarners = earnerRows.sort((a, b) => b.earnedUsd - a.earnedUsd).slice(0, 5);

  // Top Ranks (by GSV)
  const rankRows = await Promise.all(
    allUsers.slice(0, 15).map(async (u) => {
      const l = await getLeadershipJourney(u.username);
      return {
        username: u.username,
        rankName: l.achievedRankId ? l.currentRankName : 'Bronze (In Progress)',
        gsvUsd: l.gsvUsd,
      };
    })
  );
  const topRanks = rankRows.sort((a, b) => b.gsvUsd - a.gsvUsd).slice(0, 5);

  // Recent Registrations
  const recentRegistrations = [...allUsers]
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .slice(0, 6)
    .map((u) => ({
      username: u.username,
      referralCode: u.referral_code || 'N/A',
      createdAt: u.created_at || new Date().toISOString(),
    }));

  return {
    metrics: {
      totalMembers,
      activePackagesCount: activePackages.length,
      totalVolumeUsd,
      totalRewardsUsd,
    },
    topEarners,
    topRanks,
    recentRegistrations,
  };
}

module.exports = {
  getCatalogAndSettings,
  getUserPackages,
  getPortfolioSummary,
  getUserWithdrawals,
  getUserTransactions,
  withdrawReferralEarnings,
  getReferralNetwork,
  getNetworkTree,
  getLeadershipJourney,
  getAchievements,
  getEcosystemOverview,
  recordReferralClick,
  createPurchase,
  approvePendingPackage,
  rejectPendingPackage,
  getAdminDeposits,
  getAdminWithdrawals,
  approveWithdrawal,
  rejectWithdrawal,
  simulateNextDay,
  withdrawPackageProfit,
  updatePlatformSettings,
  createCatalogPackage,
  updateCatalogPackage,
  deleteCatalogPackage,
  ensureMySqlStore,
};

