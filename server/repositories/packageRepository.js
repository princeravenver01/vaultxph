const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dbDriver, getPool } = require('../config/db');
const userRepo = require('./userRepository');
const { TtpayGateway } = require('../services/ttpayGateway');
const { JdpayGateway } = require('../services/jdpayGateway');

const DEV_PKG_STORE = path.join(__dirname, '..', 'data', 'dev-packages.json');

const DEFAULT_SETTINGS = {
  incrementDays: 5,
  maxEarningPct: 300,
  minWithdrawUsd: 5,
  minReferralWithdrawUsd: 5,
  cryptoWalletAddress: 'TNSXVM4Krrtr2P2kem6CsmQpWoRhnSaD2J',
  phpRate: 58.0,
  gcashInstantDepositEnabled: true,
  ttpayInstantWithdrawalEnabled: true,
  useLiveJdpayWalletForWithdrawals: false,
  holidayBannerEnabled: false,
  holidayBannerTitle: 'Holiday Notice',
  holidayBannerMessage:
    'Today is a holiday. Scheduled accruals, deposit reviews, and payout processing may follow holiday hours.',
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
    adminProfitDeposits: [],
    pendingTreasuryJdpayOrders: [],
    developerFees: [],
    leadershipBonuses: [],
    leadershipConfig: { uplineSplitPct: 50, downlineSplitPct: 50 },
    ttpayDirectPayouts: [],
    pendingInstantOrders: [],
    receivingMethods: {
      gotyme: [],
      gcash: [],
      crypto: [],
    },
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

function toMySqlDateTime(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function parseJsonSafe(str, fallback = {}) {
  if (!str) return fallback;
  try {
    const p = JSON.parse(str);
    return p && typeof p === 'object' ? p : fallback;
  } catch {
    return fallback;
  }
}

let relationalColumnsReady = false;
async function ensureRelationalColumns(pool) {
  if (relationalColumnsReady || !pool) return;
  try {
    const [upCols] = await pool.execute('SHOW COLUMNS FROM user_packages');
    const upNames = new Set(upCols.map((c) => c.Field));
    if (!upNames.has('package_slug')) {
      await pool.execute('ALTER TABLE user_packages ADD COLUMN package_slug VARCHAR(60) NULL AFTER package_id');
    }
    if (!upNames.has('extra_json')) {
      await pool.execute('ALTER TABLE user_packages ADD COLUMN extra_json LONGTEXT NULL AFTER receipt_image');
    }
    await pool.execute('ALTER TABLE user_packages MODIFY COLUMN payment_method VARCHAR(40) NOT NULL');

    const [pkgCols] = await pool.execute('SHOW COLUMNS FROM packages');
    const pkgNames = new Set(pkgCols.map((c) => c.Field));
    if (!pkgNames.has('extra_json')) {
      await pool.execute('ALTER TABLE packages ADD COLUMN extra_json LONGTEXT NULL AFTER sort_order');
    }
    relationalColumnsReady = true;
  } catch (err) {
    console.warn('ensureRelationalColumns warning:', err.message);
  }
}

async function syncMemoryToRelational(pool, store) {
  if (!pool) return;
  await ensureRelationalColumns(pool);

  // 1. platform_settings
  for (const [k, v] of Object.entries(store.settings || {})) {
    const serialized =
      v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
    await pool.execute(
      `INSERT INTO platform_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [String(k), serialized]
    );
  }

  // 2. packages
  const pkgSlugs = [];
  for (const p of store.packages || []) {
    pkgSlugs.push(p.slug);
    const extra = {
      allowCustomAmount: Boolean(p.allowCustomAmount),
      minAmountUsd: p.minAmountUsd ?? null,
      maxAmountUsd: p.maxAmountUsd ?? null,
      hasLimitedSlots: Boolean(p.hasLimitedSlots),
      maxSlots: p.maxSlots ?? null,
      slotUsedOffset: Number(p.slotUsedOffset || 0),
      hasPeriodLimit: Boolean(p.hasPeriodLimit),
      periodStart: p.periodStart ?? null,
      periodEnd: p.periodEnd ?? null,
    };
    await pool.execute(
      `INSERT INTO packages (
        slug, name, price_usd, starting_rate, max_rate, increment_days,
        max_earning_pct, has_custom_rules, custom_min_withdraw_usd, custom_max_earning_pct,
        is_popular, is_active, sort_order, extra_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON DUPLICATE KEY UPDATE
        name = VALUES(name),
        price_usd = VALUES(price_usd),
        starting_rate = VALUES(starting_rate),
        max_rate = VALUES(max_rate),
        increment_days = VALUES(increment_days),
        max_earning_pct = VALUES(max_earning_pct),
        has_custom_rules = VALUES(has_custom_rules),
        custom_min_withdraw_usd = VALUES(custom_min_withdraw_usd),
        custom_max_earning_pct = VALUES(custom_max_earning_pct),
        is_popular = VALUES(is_popular),
        sort_order = VALUES(sort_order),
        extra_json = VALUES(extra_json)`,
      [
        p.slug,
        p.name,
        Number(p.priceUsd || 0),
        Number(p.startingRate || 0),
        Number(p.maxRate || 0),
        Math.max(1, Number(p.incrementDays || store.settings?.incrementDays || 5)),
        Number(p.customMaxEarningPct ?? store.settings?.maxEarningPct ?? 300),
        p.hasCustomRules ? 1 : 0,
        p.customMinWithdrawUsd != null ? Number(p.customMinWithdrawUsd) : null,
        p.customMaxEarningPct != null ? Number(p.customMaxEarningPct) : null,
        p.isPopular ? 1 : 0,
        Number(p.sortOrder || 0),
        JSON.stringify(extra),
      ]
    );
  }
  if (pkgSlugs.length > 0) {
    const placeholders = pkgSlugs.map(() => '?').join(',');
    await pool.execute(`DELETE FROM packages WHERE slug NOT IN (${placeholders})`, pkgSlugs);
  }

  // 3. user_packages
  const [userRows] = await pool.execute('SELECT id, username FROM users');
  const userIdByUsername = new Map(
    userRows.map((u) => [String(u.username || '').toLowerCase(), u.id])
  );
  const [pkgIdRows] = await pool.execute('SELECT id, slug FROM packages');
  const pkgIdBySlug = new Map(pkgIdRows.map((r) => [r.slug, r.id]));

  const activeUids = [];
  for (const up of store.userPackages || []) {
    const userId = userIdByUsername.get(String(up.username || '').toLowerCase());
    if (!userId) {
      console.warn('syncMemoryToRelational: user not found in users table for', up.username);
      continue;
    }
    activeUids.push(up.uid);
    const pkgId = pkgIdBySlug.get(up.packageSlug) || null;
    const extra = {
      receivingAccountLabel: up.receivingAccountLabel || '',
      feePct: Number(up.feePct || 0),
      feeUsd: Number(up.feeUsd || 0),
      totalDueUsd: Number(up.totalDueUsd || up.amountUsd || 0),
      lockedRatePhp: up.lockedRatePhp ?? null,
      rateSource: up.rateSource || null,
      rateLockedAt: up.rateLockedAt || null,
      totalDuePhp: up.totalDuePhp ?? null,
      rejectionReason: up.rejectionReason || null,
      rejectedAt: up.rejectedAt || null,
      profitLogs: Array.isArray(up.profitLogs) ? up.profitLogs : [],
      ...(up.ttpayOutTradeNo ? {
        ttpayFeePct: up.ttpayFeePct ?? null,
        ttpayFeePhp: up.ttpayFeePhp ?? null,
        ttpayChargePhp: up.ttpayChargePhp ?? null,
        ttpayAmountCents: up.ttpayAmountCents ?? null,
        ttpayReferenceId: up.ttpayReferenceId || null,
        ttpayOutTradeNo: up.ttpayOutTradeNo || null,
        ttpayTradeNo: up.ttpayTradeNo || null,
        ttpayPayUrl: up.ttpayPayUrl || null,
        ttpayStatus: up.ttpayStatus || null,
        ttpayVerified: Boolean(up.ttpayVerified),
        ttpayVerifiedAt: up.ttpayVerifiedAt || null,
        ttpayQuerySnapshot: up.ttpayQuerySnapshot || null,
        ttpayAutoSweep: up.ttpayAutoSweep || null,
      } : {}),
    };
    await pool.execute(
      `INSERT INTO user_packages (
        uid, user_id, package_id, package_slug, package_name, amount_usd,
        starting_rate, max_rate, increment_days, max_earning_pct, max_earning_usd,
        min_withdraw_usd, current_rate, streak_days, days_elapsed, total_earned_usd,
        available_profit_usd, payment_method, payment_reference, receipt_image,
        extra_json, status, activated_at, last_accrual_at, next_accrual_at, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        package_id = VALUES(package_id),
        package_slug = VALUES(package_slug),
        package_name = VALUES(package_name),
        amount_usd = VALUES(amount_usd),
        starting_rate = VALUES(starting_rate),
        max_rate = VALUES(max_rate),
        increment_days = VALUES(increment_days),
        max_earning_pct = VALUES(max_earning_pct),
        max_earning_usd = VALUES(max_earning_usd),
        min_withdraw_usd = VALUES(min_withdraw_usd),
        current_rate = VALUES(current_rate),
        streak_days = VALUES(streak_days),
        days_elapsed = VALUES(days_elapsed),
        total_earned_usd = VALUES(total_earned_usd),
        available_profit_usd = VALUES(available_profit_usd),
        payment_method = VALUES(payment_method),
        payment_reference = VALUES(payment_reference),
        receipt_image = COALESCE(VALUES(receipt_image), receipt_image),
        extra_json = VALUES(extra_json),
        status = VALUES(status),
        activated_at = VALUES(activated_at),
        last_accrual_at = VALUES(last_accrual_at),
        next_accrual_at = VALUES(next_accrual_at),
        completed_at = VALUES(completed_at)`,
      [
        up.uid,
        userId,
        pkgId,
        up.packageSlug || null,
        up.packageName,
        Number(up.amountUsd || 0),
        Number(up.startingRate || 0),
        Number(up.maxRate || 0),
        Number(up.incrementDays || 5),
        Number(up.maxEarningPct || 300),
        Number(up.maxEarningUsd || 0),
        Number(up.minWithdrawUsd ?? 5),
        Number(up.currentRate || 0),
        Number(up.streakDays || 0),
        Number(up.daysElapsed || 0),
        Number(up.totalEarnedUsd || 0),
        Number(up.availableProfitUsd || 0),
        String(up.paymentMethod || 'crypto'),
        up.paymentReference || null,
        up.receiptImage || null,
        JSON.stringify(extra),
        up.status || 'pending_approval',
        toMySqlDateTime(up.activatedAt),
        toMySqlDateTime(up.lastAccrualAt),
        toMySqlDateTime(up.nextAccrualAt),
        toMySqlDateTime(up.completedAt),
        toMySqlDateTime(up.createdAt) || toMySqlDateTime(new Date()),
      ]
    );
  }
  if (activeUids.length > 0) {
    const placeholders = activeUids.map(() => '?').join(',');
    await pool.execute(`DELETE FROM user_packages WHERE uid NOT IN (${placeholders})`, activeUids);
  } else {
    await pool.execute('DELETE FROM user_packages');
  }
}

async function syncRelationalToMemory(pool) {
  if (!pool) return;
  await ensureRelationalColumns(pool);

  const [settingRows] = await pool.execute('SELECT setting_key, setting_value FROM platform_settings');
  if (settingRows.length > 0) {
    for (const r of settingRows) {
      const rawVal = r.setting_value;
      if (rawVal === '[object Object]') {
        continue;
      }
      if (r.setting_key === 'cryptoWalletAddress') {
        devStore.settings[r.setting_key] = rawVal;
      } else if (rawVal === 'true') {
        devStore.settings[r.setting_key] = true;
      } else if (rawVal === 'false') {
        devStore.settings[r.setting_key] = false;
      } else if (typeof rawVal === 'string' && (rawVal.startsWith('{') || rawVal.startsWith('['))) {
        const parsedJson = parseJsonSafe(rawVal, null);
        devStore.settings[r.setting_key] = parsedJson !== null ? parsedJson : rawVal;
      } else {
        const num = Number(rawVal);
        devStore.settings[r.setting_key] = rawVal !== '' && Number.isFinite(num) ? num : rawVal;
      }
    }
  }

  const [pkgRows] = await pool.execute('SELECT * FROM packages WHERE is_active = 1 ORDER BY sort_order ASC, id ASC');
  if (pkgRows.length > 0) {
    devStore.packages = pkgRows.map((r) => {
      const extra = parseJsonSafe(r.extra_json, {});
      return {
        id: Number(r.id),
        slug: r.slug,
        name: r.name,
        priceUsd: Number(r.price_usd),
        startingRate: Number(r.starting_rate),
        maxRate: Number(r.max_rate),
        incrementDays: Number(r.increment_days || 5),
        isPopular: Boolean(r.is_popular),
        sortOrder: Number(r.sort_order || 0),
        hasCustomRules: Boolean(r.has_custom_rules),
        customMinWithdrawUsd: r.custom_min_withdraw_usd != null ? Number(r.custom_min_withdraw_usd) : null,
        customMaxEarningPct: r.custom_max_earning_pct != null ? Number(r.custom_max_earning_pct) : null,
        ...extra,
      };
    });
  }

  const kvReceiptByUid = new Map(
    (devStore.userPackages || [])
      .filter((p) => p && p.uid && p.receiptImage)
      .map((p) => [p.uid, p.receiptImage])
  );

  const [upRows] = await pool.execute(
    `SELECT up.*, u.username, p.slug AS catalog_slug
     FROM user_packages up
     JOIN users u ON u.id = up.user_id
     LEFT JOIN packages p ON p.id = up.package_id
     ORDER BY up.created_at DESC`
  );
  devStore.userPackages = upRows.map((r) => {
    const extra = parseJsonSafe(r.extra_json, {});
    return {
      ...extra,
      uid: r.uid,
      username: r.username,
      packageSlug: r.package_slug || r.catalog_slug || String(r.package_name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      packageName: r.package_name,
      amountUsd: Number(r.amount_usd),
      startingRate: Number(r.starting_rate),
      maxRate: Number(r.max_rate),
      incrementDays: Number(r.increment_days),
      maxEarningPct: Number(r.max_earning_pct),
      maxEarningUsd: Number(r.max_earning_usd),
      minWithdrawUsd: Number(r.min_withdraw_usd),
      currentRate: Number(r.current_rate),
      streakDays: Number(r.streak_days),
      daysElapsed: Number(r.days_elapsed),
      totalEarnedUsd: Number(r.total_earned_usd),
      availableProfitUsd: Number(r.available_profit_usd),
      paymentMethod: r.payment_method,
      paymentReference: r.payment_reference || '',
      receiptImage: r.receipt_image || kvReceiptByUid.get(r.uid) || null,
      status: r.status,
      activatedAt: r.activated_at ? new Date(r.activated_at).toISOString() : null,
      lastAccrualAt: r.last_accrual_at ? new Date(r.last_accrual_at).toISOString() : null,
      nextAccrualAt: r.next_accrual_at ? new Date(r.next_accrual_at).toISOString() : null,
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    };
  });
}

async function saveDevStore(store) {
  if (dbDriver === 'mysql') {
    const pool = getPool();
    if (pool) {
      try {
        await syncMemoryToRelational(pool, store);
        const storeForKv = {
          ...store,
          userPackages: (store.userPackages || []).map(({ receiptImage, ...rest }) => rest),
        };
        await pool.execute(
          `INSERT INTO vaultx_kv_store (store_key, store_value)
           VALUES ('packages_store', ?)
           ON DUPLICATE KEY UPDATE store_value = VALUES(store_value)`,
          [JSON.stringify(storeForKv)]
        );
      } catch (err) {
        console.error('Could not persist packages_store to MySQL:', err.message);
        throw err;
      }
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

async function syncFromMySql() {
  if (dbDriver !== 'mysql') return;
  const pool = getPool();
  if (!pool) return;
  try {
    const [rows] = await pool.execute(
      "SELECT store_value FROM vaultx_kv_store WHERE store_key = 'packages_store' LIMIT 1"
    );
    if (rows[0]?.store_value) {
      const parsed = JSON.parse(rows[0].store_value);
      if (parsed && Array.isArray(parsed.packages)) {
        Object.assign(devStore, createInitialStore(), parsed);
      }
    }
    await syncRelationalToMemory(pool);
  } catch (err) {
    console.warn('syncFromMySql warning:', err.message);
  }
}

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
  await ensureRelationalColumns(pool);

  const [rows] = await pool.execute(
    "SELECT store_value FROM vaultx_kv_store WHERE store_key = 'packages_store' LIMIT 1"
  );
  if (rows[0]?.store_value) {
    try {
      const parsed = JSON.parse(rows[0].store_value);
      if (parsed && Array.isArray(parsed.packages)) {
        Object.assign(devStore, createInitialStore(), parsed);
      }
    } catch (err) {
      console.warn('Could not parse packages_store from MySQL:', err.message);
    }
  }

  // One-time migration: if relational tables are empty, seed them from devStore
  const [[pkgCnt]] = await pool.execute('SELECT COUNT(*) AS cnt FROM packages');
  const [[upCnt]] = await pool.execute('SELECT COUNT(*) AS cnt FROM user_packages');
  if (Number(pkgCnt.cnt) === 0 || (Number(upCnt.cnt) === 0 && devStore.userPackages.length > 0)) {
    await syncMemoryToRelational(pool, devStore);
  } else {
    await syncRelationalToMemory(pool);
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

  if (!Array.isArray(record.profitLogs)) {
    record.profitLogs = [];
  }
  record.profitLogs.unshift({
    day: record.daysElapsed,
    streakDays: record.streakDays,
    ratePct: record.currentRate,
    profitUsd: credited,
    totalEarnedUsd: record.totalEarnedUsd,
    createdAt: new Date().toISOString(),
  });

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

function isWithinPeriod(pkg, now = new Date()) {
  if (!pkg || !pkg.hasPeriodLimit) {
    return { active: true, state: 'always' };
  }
  const nowMs = now.getTime();
  if (pkg.periodStart) {
    const startStr = String(pkg.periodStart).trim();
    const startMs = /^\d{4}-\d{2}-\d{2}$/.test(startStr)
      ? new Date(`${startStr}T00:00:00.000Z`).getTime()
      : new Date(startStr).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return { active: false, state: 'upcoming' };
    }
  }
  if (pkg.periodEnd) {
    const endStr = String(pkg.periodEnd).trim();
    const endMs = /^\d{4}-\d{2}-\d{2}$/.test(endStr)
      ? new Date(`${endStr}T23:59:59.999Z`).getTime()
      : new Date(endStr).getTime();
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return { active: false, state: 'ended' };
    }
  }
  return { active: true, state: 'active' };
}

function getPackageSlotsUsed(slug) {
  return devStore.userPackages.filter(
    (p) => p.packageSlug === slug && p.status !== 'rejected'
  ).length;
}

async function getCatalogAndSettings() {
  await syncFromMySql();
  const enriched = [...devStore.packages]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((pkg) => {
      const actualSlotsUsed = getPackageSlotsUsed(pkg.slug);
      const maxSlots = pkg.hasLimitedSlots && pkg.maxSlots != null ? Number(pkg.maxSlots) : null;
      const slotUsedOffset = Number(pkg.slotUsedOffset || 0);
      const slotsUsed =
        pkg.hasLimitedSlots && maxSlots != null
          ? Math.max(0, Math.min(maxSlots, actualSlotsUsed + slotUsedOffset))
          : actualSlotsUsed;
      const slotsRemaining = maxSlots != null ? Math.max(0, maxSlots - slotsUsed) : null;
      const period = isWithinPeriod(pkg);
      const isSoldOut = Boolean(pkg.hasLimitedSlots && maxSlots != null && slotsRemaining <= 0);
      return {
        ...pkg,
        actualSlotsUsed,
        slotUsedOffset,
        slotsUsed,
        slotsRemaining,
        isSoldOut,
        periodState: period.state,
        isPurchasable: !isSoldOut && period.active,
      };
    });
  return {
    settings: devStore.settings,
    packages: enriched,
  };
}

function resolveEffectiveMinWithdraw(record) {
  const catalogPkg = (devStore.packages || []).find((p) => p.slug === record?.packageSlug);
  if (
    catalogPkg?.hasCustomRules &&
    catalogPkg.customMinWithdrawUsd !== undefined &&
    catalogPkg.customMinWithdrawUsd !== null
  ) {
    return Number(catalogPkg.customMinWithdrawUsd);
  }
  if (record?.minWithdrawUsd !== undefined && record?.minWithdrawUsd !== null) {
    return Number(record.minWithdrawUsd);
  }
  return Number(devStore.settings?.minWithdrawUsd || 5);
}

async function getUserPackages(username) {
  await syncFromMySql();
  processDue24HourAccruals();
  return devStore.userPackages
    .filter((p) => p.username.toLowerCase() === String(username || '').toLowerCase())
    .map((p) => ({
      ...p,
      minWithdrawUsd: resolveEffectiveMinWithdraw(p),
    }));
}

async function distributeOneTimeReferralBonuses(userPackage) {
  // One-time 4-level referral bonus per package activation: 10%, 5%, 3%, 1%
  
  const alreadyAwarded = devStore.referralBonuses.some(
    (b) => b.userPackageUid === userPackage.uid
  );
  if (alreadyAwarded) return [];

  const allUsers = await userRepo.getAllUsers();
  const byUsername = new Map(allUsers.map((u) => [u.username.toLowerCase(), u]));
  const byCode = new Map();
  for (const u of allUsers) {
    if (u.referral_code) byCode.set(u.referral_code.toUpperCase(), u);
    if (u.username) byCode.set(u.username.toUpperCase(), u);
  }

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

const RATE_LOCK_TTL_MS = 5 * 60 * 1000; // 5 minutes
const rateLocks = new Map();
let cachedUsdtPhp = { rate: null, source: '', fetchedAtMs: 0 };

async function fetchLiveUsdtPhpRate() {
  const nowMs = Date.now();
  if (cachedUsdtPhp.rate && nowMs - cachedUsdtPhp.fetchedAtMs < 30 * 1000) {
    return { ratePhp: cachedUsdtPhp.rate, source: cachedUsdtPhp.source, live: true };
  }

  // 1. CoinGecko USDT -> PHP
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=php',
      { signal: AbortSignal.timeout(4500) }
    );
    if (res.ok) {
      const data = await res.json();
      const val = Number(data?.tether?.php);
      if (Number.isFinite(val) && val > 20 && val < 200) {
        cachedUsdtPhp = { rate: Number(val.toFixed(4)), source: 'CoinGecko USDT/PHP', fetchedAtMs: nowMs };
        return { ratePhp: cachedUsdtPhp.rate, source: cachedUsdtPhp.source, live: true };
      }
    }
  } catch {
    // fallback
  }

  // 2. Coinbase USDT -> PHP
  try {
    const res = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=USDT', {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = await res.json();
      const val = Number(data?.data?.rates?.PHP);
      if (Number.isFinite(val) && val > 20 && val < 200) {
        cachedUsdtPhp = { rate: Number(val.toFixed(4)), source: 'Coinbase USDT/PHP', fetchedAtMs: nowMs };
        return { ratePhp: cachedUsdtPhp.rate, source: cachedUsdtPhp.source, live: true };
      }
    }
  } catch {
    // fallback
  }

  // 3. Open ExchangeRate USD -> PHP
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = await res.json();
      const val = Number(data?.rates?.PHP);
      if (Number.isFinite(val) && val > 20 && val < 200) {
        cachedUsdtPhp = { rate: Number(val.toFixed(4)), source: 'ExchangeRate USD/PHP', fetchedAtMs: nowMs };
        return { ratePhp: cachedUsdtPhp.rate, source: cachedUsdtPhp.source, live: true };
      }
    }
  } catch {
    // fallback
  }

  const fallback = Number(devStore.settings?.phpRate || 58.0);
  return { ratePhp: fallback, source: 'Platform Fallback Rate', live: false };
}

async function createRateLock({ username, packageSlug } = {}) {
  // Prune expired locks
  const nowMs = Date.now();
  for (const [id, lock] of rateLocks.entries()) {
    if (lock.expiresAtMs < nowMs - 60000) {
      rateLocks.delete(id);
    }
  }

  const { ratePhp, source, live } = await fetchLiveUsdtPhpRate();
  const lockId = `LOCK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const expiresAtMs = nowMs + RATE_LOCK_TTL_MS;
  const lock = {
    lockId,
    username: String(username || '').trim(),
    packageSlug: String(packageSlug || '').trim(),
    ratePhp,
    source,
    live,
    lockedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
    ttlSeconds: 300,
  };
  rateLocks.set(lockId, lock);
  return lock;
}

async function createPurchase({
  username,
  packageSlug,
  customAmountUsd,
  rateLockId,
  paymentMethod,
  paymentReference,
  receiptImage,
  receivingAccountLabel,
}) {
  const { settings, packages } = await getCatalogAndSettings();
  const pkg = packages.find((p) => p.slug === packageSlug);
  if (!pkg) {
    throw new Error('Package not found.');
  }

  // Enforce purchase period date range
  const period = isWithinPeriod(pkg);
  if (!period.active) {
    if (period.state === 'upcoming') {
      throw new Error('This package is not open for purchase yet.');
    }
    throw new Error('The purchase period for this package has ended.');
  }

  // Enforce limited slot cap (including admin-adjusted slot offset)
  if (pkg.hasLimitedSlots && pkg.maxSlots != null) {
    if (pkg.isSoldOut || Number(pkg.slotsUsed) >= Number(pkg.maxSlots)) {
      throw new Error('This package has reached its maximum slot limit (Sold Out).');
    }
  }

  // Enforce fixed vs custom amount range
  let principalUsd = Number(pkg.priceUsd);
  if (pkg.allowCustomAmount) {
    const minAmt = Number(pkg.minAmountUsd || 0);
    const maxAmt = Number(pkg.maxAmountUsd || 0);
    const parsedCustom = Number(customAmountUsd);
    if (!Number.isFinite(parsedCustom) || parsedCustom <= 0) {
      throw new Error(`Please enter a valid custom amount between $${minAmt} and $${maxAmt}.`);
    }
    if (parsedCustom < minAmt || parsedCustom > maxAmt) {
      throw new Error(`Custom amount must be between $${minAmt} and $${maxAmt}.`);
    }
    principalUsd = Number(parsedCustom.toFixed(2));
  }

  // Validate 5-minute locked USDT -> PHP rate if provided
  const nowIso = new Date().toISOString();
  let lockedRatePhp = Number(settings.phpRate || 58);
  let rateSource = 'Platform Rate';
  let rateLockedAt = nowIso;
  if (rateLockId) {
    const lock = rateLocks.get(String(rateLockId));
    if (!lock || Date.now() > lock.expiresAtMs) {
      throw new Error('The 5-minute locked USDT/PHP rate has expired. Please refresh the rate lock and try again.');
    }
    lockedRatePhp = Number(lock.ratePhp);
    rateSource = lock.source || 'Live USDT/PHP';
    rateLockedAt = lock.lockedAt;
  } else {
    const liveRate = await fetchLiveUsdtPhpRate();
    lockedRatePhp = Number(liveRate.ratePhp);
    rateSource = liveRate.source;
  }
  const totalDuePhp = Number((principalUsd * lockedRatePhp).toFixed(2));

  const isAutoApproved = false; // Manual admin approval for all deposits (Payment API Gateway removed)
  const feePct = 0;
  const feeUsd = Number(((principalUsd * feePct) / 100).toFixed(2));
  const totalDueUsd = Number((principalUsd + feeUsd).toFixed(2));
  const effectiveMaxPct =
    pkg.hasCustomRules && pkg.customMaxEarningPct !== undefined && pkg.customMaxEarningPct !== null
      ? Number(pkg.customMaxEarningPct)
      : Number(settings.maxEarningPct);
  const effectiveMinWd =
    pkg.hasCustomRules && pkg.customMinWithdrawUsd !== undefined && pkg.customMinWithdrawUsd !== null
      ? Number(pkg.customMinWithdrawUsd)
      : Number(settings.minWithdrawUsd);
  const maxEarningUsd = Number(((principalUsd * effectiveMaxPct) / 100).toFixed(2));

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
    amountUsd: principalUsd,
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
    paymentReference: paymentReference || `DEP-${Date.now().toString().slice(-6)}`,
    receivingAccountLabel: receivingAccountLabel || '',
    feePct,
    feeUsd,
    totalDueUsd,
    lockedRatePhp,
    rateSource,
    rateLockedAt,
    totalDuePhp,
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
    await saveDevStore(devStore);
    return record;

  return record;
}

async function approvePendingPackage(uid) {
  await syncFromMySql();
  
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
  await evaluateLeadershipBonuses();
  await saveDevStore(devStore);
  return record;
}

async function createTtpayInstantPurchase({
  username,
  packageSlug,
  customAmountUsd,
  rateLockId,
  paymentReference,
  paymentMethod = 'gcash_instant',
  notifyUrl,
}) {
  const { settings, packages } = await getCatalogAndSettings();
  if (!settings?.gcashInstantDepositEnabled) {
    throw new Error('GCash Instant deposit is currently disabled by Admin.');
  }
  const pkg = packages.find((p) => p.slug === packageSlug);
  if (!pkg) {
    throw new Error('Package not found.');
  }

  const period = isWithinPeriod(pkg);
  if (!period.active) {
    throw new Error(
      period.state === 'upcoming'
        ? 'This package is not open for purchase yet.'
        : 'The purchase period for this package has ended.'
    );
  }

  if (pkg.hasLimitedSlots && pkg.maxSlots != null) {
    if (pkg.isSoldOut || Number(pkg.slotsUsed) >= Number(pkg.maxSlots)) {
      throw new Error('This package has reached its maximum slot limit (Sold Out).');
    }
  }

  let principalUsd = Number(pkg.priceUsd);
  if (pkg.allowCustomAmount) {
    const minAmt = Number(pkg.minAmountUsd || 0);
    const maxAmt = Number(pkg.maxAmountUsd || 0);
    const parsedCustom = Number(customAmountUsd);
    if (!Number.isFinite(parsedCustom) || parsedCustom <= 0 || parsedCustom < minAmt || parsedCustom > maxAmt) {
      throw new Error(`Custom amount must be between $${minAmt} and $${maxAmt}.`);
    }
    principalUsd = Number(parsedCustom.toFixed(2));
  }

  const nowIso = new Date().toISOString();
  let lockedRatePhp = Number(settings.phpRate || 58);
  let rateSource = 'Platform Rate';
  let rateLockedAt = nowIso;
  if (rateLockId) {
    const lock = rateLocks.get(String(rateLockId));
    if (!lock || Date.now() > lock.expiresAtMs) {
      throw new Error('The 5-minute locked USDT/PHP rate has expired. Please refresh the rate lock and try again.');
    }
    lockedRatePhp = Number(lock.ratePhp);
    rateSource = lock.source || 'Live USDT/PHP';
    rateLockedAt = lock.lockedAt;
  } else {
    const liveRate = await fetchLiveUsdtPhpRate();
    lockedRatePhp = Number(liveRate.ratePhp);
    rateSource = liveRate.source;
  }

  const basePhp = Number((principalUsd * lockedRatePhp).toFixed(2));
  const ttpayFeePct = 2;
  const ttpayFeePhp = Number((basePhp * (ttpayFeePct / 100)).toFixed(2));
  const totalChargePhp = Number((basePhp + ttpayFeePhp).toFixed(2));
  const amountCents = Math.round(totalChargePhp * 100);

  const referenceId = crypto.randomUUID();
  const outTradeNo = `VXP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const gateway = new JdpayGateway();
  const gwResp = await gateway.createPayment({
    reference_id: referenceId,
    out_trade_no: outTradeNo,
    amount: amountCents,
    notify_url: notifyUrl,
  });

  if (!gwResp || gwResp.code !== 0 || !gwResp.data?.pay_url) {
    throw new Error(gwResp?.message || 'GCash Instant gateway failed to create payment checkout.');
  }

  const tradeNo = gwResp.data.trade_no || null;
  const payUrl = gwResp.data.pay_url;

  const effectiveMaxPct =
    pkg.hasCustomRules && pkg.customMaxEarningPct !== undefined && pkg.customMaxEarningPct !== null
      ? Number(pkg.customMaxEarningPct)
      : Number(settings.maxEarningPct);
  const effectiveMinWd =
    pkg.hasCustomRules && pkg.customMinWithdrawUsd !== undefined && pkg.customMinWithdrawUsd !== null
      ? Number(pkg.customMinWithdrawUsd)
      : Number(settings.minWithdrawUsd);
  const maxEarningUsd = Number(((principalUsd * effectiveMaxPct) / 100).toFixed(2));
  const effectiveIncrementDays =
    pkg.incrementDays !== undefined && pkg.incrementDays !== null
      ? Number(pkg.incrementDays)
      : Number(settings.incrementDays || 5);

  const cleanInstantMethod = ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(paymentMethod)
    ? paymentMethod
    : 'gcash_instant';
  const instantLabel =
    cleanInstantMethod === 'maya_instant'
      ? 'Maya Instant (TTpay)'
      : cleanInstantMethod === 'gotyme_instant'
        ? 'GoTyme Instant (TTpay)'
        : 'GCash Instant (TTpay)';

  const record = {
    uid: generateNextPackageId(),
    username,
    packageSlug: pkg.slug,
    packageName: pkg.name,
    amountUsd: principalUsd,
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
    paymentMethod: cleanInstantMethod,
    paymentReference: String(paymentReference || '').trim() || outTradeNo,
    receivingAccountLabel: instantLabel,
    feePct: ttpayFeePct,
    feeUsd: Number((principalUsd * (ttpayFeePct / 100)).toFixed(2)),
    totalDueUsd: principalUsd,
    lockedRatePhp,
    rateSource,
    rateLockedAt,
    totalDuePhp: basePhp,
    ttpayFeePct,
    ttpayFeePhp,
    ttpayChargePhp: totalChargePhp,
    ttpayAmountCents: amountCents,
    ttpayReferenceId: referenceId,
    ttpayOutTradeNo: outTradeNo,
    ttpayTradeNo: tradeNo,
    ttpayPayUrl: payUrl,
    ttpayStatus: 'pending',
    ttpayVerified: false,
    receiptImage: null,
    status: 'pending_approval',
    activatedAt: null,
    lastAccrualAt: null,
    nextAccrualAt: null,
    completedAt: null,
    createdAt: nowIso,
  };

  if (!Array.isArray(devStore.pendingInstantOrders)) {
    devStore.pendingInstantOrders = [];
  }
  devStore.pendingInstantOrders.unshift(record);
  await saveDevStore(devStore);

  return {
    item: record,
    payUrl,
    tradeNo,
    outTradeNo,
    basePhp,
    feePct: ttpayFeePct,
    feePhp: ttpayFeePhp,
    chargePhp: totalChargePhp,
    amountCents,
  };
}

async function getTtpaySweepConfig() {
  await syncFromMySql();
  const cfg = devStore.settings?.ttpaySweep || {};
  const logs = (devStore.userPackages || [])
    .filter((p) => p.paymentMethod === 'gcash_instant' && (p.ttpayAutoSweep || p.ttpayVerified))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => ({
      uid: p.uid,
      username: p.username,
      packageName: p.packageName,
      amountUsd: p.amountUsd,
      totalDuePhp: p.totalDuePhp,
      ttpayChargePhp: p.ttpayChargePhp,
      ttpayVerified: Boolean(p.ttpayVerified),
      ttpayAutoSweep: p.ttpayAutoSweep || null,
      createdAt: p.createdAt,
    }));

  const summary = {
    totalCount: logs.length,
    completedCount: logs.filter((l) => l.ttpayAutoSweep?.status === 'completed').length,
    dispatchedCount: logs.filter((l) => l.ttpayAutoSweep?.status === 'dispatched').length,
    failedCount: logs.filter((l) => l.ttpayAutoSweep?.status === 'failed').length,
    skippedCount: logs.filter((l) => String(l.ttpayAutoSweep?.status || '').startsWith('skipped')).length,
    totalSweptPhp: Number(
      logs
        .filter((l) => ['completed', 'dispatched'].includes(l.ttpayAutoSweep?.status))
        .reduce((sum, l) => sum + Number(l.ttpayAutoSweep?.sweepAmountPhp || 0), 0)
        .toFixed(2)
    ),
    totalReferralReservePhp: Number(
      logs
        .reduce((sum, l) => sum + Number(l.ttpayAutoSweep?.referralReservePhp || 0), 0)
        .toFixed(2)
    ),
  };

  return {
    config: {
      enabled: Boolean(cfg.enabled),
      channel: cfg.channel === 'gotyme' ? 'gotyme' : 'gcash',
      accountName: String(cfg.accountName || ''),
      accountNumber: String(cfg.accountNumber || ''),
      updatedAt: cfg.updatedAt || null,
      gcashInstantDepositEnabled: Boolean(devStore.settings?.gcashInstantDepositEnabled),
      ttpayInstantWithdrawalEnabled: Boolean(devStore.settings?.ttpayInstantWithdrawalEnabled),
      useLiveJdpayWalletForWithdrawals: Boolean(devStore.settings?.useLiveJdpayWalletForWithdrawals),
      withdrawalsEnabled: devStore.settings?.withdrawalsEnabled !== false,
    },
    logs,
    summary,
  };
}

async function updateTtpaySweepConfig({
  enabled,
  channel,
  accountName,
  accountNumber,
  gcashInstantDepositEnabled,
  ttpayInstantWithdrawalEnabled,
  useLiveJdpayWalletForWithdrawals,
  withdrawalsEnabled,
}) {
  await syncFromMySql();
  if (!devStore.settings) devStore.settings = { ...DEFAULT_SETTINGS };

  if (gcashInstantDepositEnabled !== undefined) {
    devStore.settings.gcashInstantDepositEnabled = Boolean(gcashInstantDepositEnabled);
  }
  if (ttpayInstantWithdrawalEnabled !== undefined) {
    devStore.settings.ttpayInstantWithdrawalEnabled = Boolean(ttpayInstantWithdrawalEnabled);
  }
  if (useLiveJdpayWalletForWithdrawals !== undefined) {
    devStore.settings.useLiveJdpayWalletForWithdrawals = Boolean(useLiveJdpayWalletForWithdrawals);
  }
  if (withdrawalsEnabled !== undefined) {
    devStore.settings.withdrawalsEnabled = Boolean(withdrawalsEnabled);
  }

  if (
    enabled !== undefined ||
    channel !== undefined ||
    accountName !== undefined ||
    accountNumber !== undefined
  ) {
    const cleanChannel = String(channel || devStore.settings?.ttpaySweep?.channel || 'gcash').toLowerCase() === 'gotyme' ? 'gotyme' : 'gcash';
    const cleanName = String(accountName ?? devStore.settings?.ttpaySweep?.accountName ?? '').trim();
    const cleanNumber = String(accountNumber ?? devStore.settings?.ttpaySweep?.accountNumber ?? '').trim();
    const isEnabled = enabled !== undefined ? Boolean(enabled) : Boolean(devStore.settings?.ttpaySweep?.enabled);

    if (isEnabled && (!cleanName || !cleanNumber)) {
      throw new Error('Please enter both the destination Account Name and Account / Mobile Number.');
    }

    devStore.settings.ttpaySweep = {
      enabled: isEnabled,
      channel: cleanChannel,
      accountName: cleanName,
      accountNumber: cleanNumber,
      updatedAt: new Date().toISOString(),
    };
  }

  await saveDevStore(devStore);
  return {
    ...(devStore.settings.ttpaySweep || { enabled: false, channel: 'gcash', accountName: '', accountNumber: '' }),
    gcashInstantDepositEnabled: Boolean(devStore.settings.gcashInstantDepositEnabled),
    ttpayInstantWithdrawalEnabled: Boolean(devStore.settings.ttpayInstantWithdrawalEnabled),
    useLiveJdpayWalletForWithdrawals: Boolean(devStore.settings.useLiveJdpayWalletForWithdrawals),
    withdrawalsEnabled: devStore.settings.withdrawalsEnabled !== false,
  };
}

function getTtpayChannelAttempts(channelLabel) {
  const upper = String(channelLabel || '').toUpperCase();
  if (!upper || upper.includes('CRYPTO') || upper.includes('USDT') || upper.includes('TRC20')) {
    return null;
  }
  if (upper.includes('GCASH')) {
    return [
      { bank_type: 'EWALLET', bank_code: 'GXCHPHM2XXX' },
      { bank_type: 'EWALLET', bank_code: 'gcash' },
      { bank_type: 'BANK', bank_code: 'gcash' },
    ];
  }
  if (upper.includes('GOTYME')) {
    return [
      { bank_type: 'BANK', bank_code: 'gotyme' },
      { bank_type: 'BANK', bank_code: 'GOTYPHM2XXX' },
      { bank_type: 'EWALLET', bank_code: 'gotyme' },
    ];
  }
  if (upper.includes('MAYA') || upper.includes('PAYMAYA')) {
    return [
      { bank_type: 'EWALLET', bank_code: 'PAPHPHM1XXX' },
      { bank_type: 'EWALLET', bank_code: 'paymaya' },
      { bank_type: 'BANK', bank_code: 'paymaya' },
    ];
  }
  if (upper.includes('BDO')) return [{ bank_type: 'BANK', bank_code: 'bdouni' }];
  if (upper.includes('BPI')) return [{ bank_type: 'BANK', bank_code: 'bpi' }];
  if (upper.includes('UNIONBANK') || upper.includes('UBP')) return [{ bank_type: 'BANK', bank_code: 'unionbank' }];
  if (upper.includes('METROBANK') || upper.includes('MBTC')) return [{ bank_type: 'BANK', bank_code: 'metrobank' }];
  const fallback = upper.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'other';
  return [{ bank_type: 'BANK', bank_code: fallback }];
}

function parsePayoutAccountDetails(payoutAccount, fallbackUsername) {
  const raw = String(payoutAccount || '').trim();
  const match = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return {
      accountNumber: match[1].trim(),
      accountName: match[2].trim() || String(fallbackUsername || 'VaultX Member'),
    };
  }
  return {
    accountNumber: raw,
    accountName: String(fallbackUsername || 'VaultX Member'),
  };
}

async function executeTtpayAutoSweepForPackage(record, payoutNotifyUrl = '') {
  if (!record || record.paymentMethod !== 'gcash_instant') return null;
  if (record.ttpayAutoSweep && ['dispatched', 'completed'].includes(record.ttpayAutoSweep.status)) {
    return record.ttpayAutoSweep;
  }

  const cfg = devStore.settings?.ttpaySweep || {};
  if (!cfg.enabled || !cfg.accountName || !cfg.accountNumber) {
    record.ttpayAutoSweep = {
      status: 'skipped_unconfigured',
      reason: 'Admin TTpay Auto-Sweep destination account is not enabled/configured.',
      attemptedAt: new Date().toISOString(),
    };
    await saveDevStore(devStore);
    return record.ttpayAutoSweep;
  }

  // Detect all 4-level referral bonuses awarded for this specific deposit
  const awardedBonuses = (devStore.referralBonuses || []).filter(
    (b) => b.userPackageUid === record.uid
  );
  const referralReserveUsd = Number(
    awardedBonuses.reduce((sum, b) => sum + Number(b.bonusUsd || 0), 0).toFixed(2)
  );
  const ratePhp = Number(record.lockedRatePhp || devStore.settings?.phpRate || 58);
  const referralReservePhp = Number((referralReserveUsd * ratePhp).toFixed(2));
  const referralReserveCents = Math.round(referralReservePhp * 100);

  const netReceivedPhp =
    Number(record.ttpayQuerySnapshot?.received_amount || 0) > 0
      ? Number((Number(record.ttpayQuerySnapshot.received_amount) / 100).toFixed(2))
      : Number(record.totalDuePhp || 0);

  const targetSweepPhp = Math.max(0, Number((netReceivedPhp - referralReservePhp).toFixed(2)));
  const targetSweepCents = Math.round(targetSweepPhp * 100);

  if (targetSweepCents < 100) {
    record.ttpayAutoSweep = {
      status: 'skipped_below_min',
      netReceivedPhp,
      referralReserveUsd,
      referralReservePhp,
      sweepAmountPhp: targetSweepPhp,
      referralCount: awardedBonuses.length,
      reason: 'Remaining amount after referral reserve is below ₱1.00.',
      attemptedAt: new Date().toISOString(),
    };
    await saveDevStore(devStore);
    return record.ttpayAutoSweep;
  }

  const gateway = new JdpayGateway();
  // Check live merchant balance and strictly protect referral reserve
  const walletResp = await gateway.queryWallets();
  const liveBalanceCents = Number(walletResp?.data?.balance ?? -1);
  let sweepCents = targetSweepCents;
  if (liveBalanceCents >= 0) {
    // Account for TTpay's ₱6.00 (600 centavos) transfer fee so referral reserve stays intact
    const maxSafeSweepCents = Math.max(0, liveBalanceCents - referralReserveCents - 600);
    if (maxSafeSweepCents < 100) {
      record.ttpayAutoSweep = {
        status: 'failed',
        channel: cfg.channel,
        accountName: cfg.accountName,
        accountNumber: cfg.accountNumber,
        netReceivedPhp,
        referralReserveUsd,
        referralReservePhp,
        sweepAmountPhp: targetSweepPhp,
        referralCount: awardedBonuses.length,
        error: `Insufficient TTpay balance (₱${(liveBalanceCents / 100).toFixed(2)}) to preserve ₱${referralReservePhp.toFixed(2)} referral reserve.`,
        attemptedAt: new Date().toISOString(),
      };
      await saveDevStore(devStore);
      return record.ttpayAutoSweep;
    }
    sweepCents = Math.min(targetSweepCents, maxSafeSweepCents);
  }

  const sweepPhp = Number((sweepCents / 100).toFixed(2));
  const isGcash = cfg.channel === 'gcash';
  const attempts = isGcash
    ? [
        { bank_type: 'EWALLET', bank_code: 'GXCHPHM2XXX' },
        { bank_type: 'EWALLET', bank_code: 'gcash' },
        { bank_type: 'BANK', bank_code: 'gcash' },
      ]
    : [
        { bank_type: 'BANK', bank_code: 'gotyme' },
        { bank_type: 'BANK', bank_code: 'GOTYPHM2XXX' },
        { bank_type: 'EWALLET', bank_code: 'gotyme' },
      ];

  let payoutResp = null;
  let lastOutTradeNo = '';
  for (const attempt of attempts) {
    lastOutTradeNo = `SWP-${record.uid}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const payload = {
      reference_id: crypto.randomUUID(),
      out_trade_no: lastOutTradeNo,
      amount: sweepCents,
      bank_params: {
        account_name: cfg.accountName,
        bank_type: attempt.bank_type,
        bank_code: attempt.bank_code,
        account_number: cfg.accountNumber,
        mobile_number: cfg.accountNumber,
      },
    };
    if (payoutNotifyUrl) {
      payload.notify_url = payoutNotifyUrl;
    }
    payoutResp = await gateway.createPayout(payload);
    if (!payoutResp || Number(payoutResp.code) !== 70001) {
      break;
    }
  }

  if (payoutResp && payoutResp.code === 0) {
    const tradeNo = payoutResp.data?.trade_no || payoutResp.data?.trade_2o || null;
    record.ttpayAutoSweep = {
      status: 'dispatched',
      channel: cfg.channel,
      accountName: cfg.accountName,
      accountNumber: cfg.accountNumber,
      netReceivedPhp,
      referralReserveUsd,
      referralReservePhp,
      referralCount: awardedBonuses.length,
      sweepAmountPhp: sweepPhp,
      outTradeNo: lastOutTradeNo,
      tradeNo,
      dispatchedAt: new Date().toISOString(),
    };
  } else {
    record.ttpayAutoSweep = {
      status: 'failed',
      channel: cfg.channel,
      accountName: cfg.accountName,
      accountNumber: cfg.accountNumber,
      netReceivedPhp,
      referralReserveUsd,
      referralReservePhp,
      referralCount: awardedBonuses.length,
      sweepAmountPhp: sweepPhp,
      outTradeNo: lastOutTradeNo,
      error: payoutResp?.message || 'Gateway rejected auto-sweep transfer.',
      attemptedAt: new Date().toISOString(),
    };
  }

  await saveDevStore(devStore);
  return record.ttpayAutoSweep;
}

async function retryTtpayAutoSweep(uid, payoutNotifyUrl = '') {
  await syncFromMySql();
  const record = (devStore.userPackages || []).find((p) => p.uid === uid);
  if (!record || record.paymentMethod !== 'gcash_instant') {
    throw new Error('GCash Instant deposit record not found.');
  }
  if (!record.ttpayVerified) {
    throw new Error('Deposit payment is not verified yet.');
  }
  if (record.ttpayAutoSweep && ['dispatched', 'completed'].includes(record.ttpayAutoSweep.status)) {
    return record.ttpayAutoSweep;
  }
  return executeTtpayAutoSweepForPackage(record, payoutNotifyUrl);
}

async function syncTtpayAutoSweepStatus(uid) {
  await syncFromMySql();
  const record = (devStore.userPackages || []).find((p) => p.uid === uid);
  if (!record || !record.ttpayAutoSweep?.outTradeNo) {
    throw new Error('Auto-sweep transfer record not found.');
  }
  const gateway = new JdpayGateway();
  const resp = await gateway.queryTransfer({
    reference_id: crypto.randomUUID(),
    out_trade_no: record.ttpayAutoSweep.outTradeNo,
  });
  if (!resp || resp.code !== 0 || !resp.data) {
    throw new Error(resp?.message || 'Unable to query transfer status from TTpay.');
  }
  const statusNum = Number(resp.data.transfer_status ?? -1);
  if (statusNum === 2) {
    record.ttpayAutoSweep.status = 'completed';
    record.ttpayAutoSweep.completedAt = new Date().toISOString();
    record.ttpayAutoSweep.tradeNo = resp.data.trade_no || record.ttpayAutoSweep.tradeNo;
    record.ttpayAutoSweep.error = null;
    await saveDevStore(devStore);
  } else if (statusNum === 3) {
    record.ttpayAutoSweep.status = 'failed';
    record.ttpayAutoSweep.failedAt = new Date().toISOString();
    record.ttpayAutoSweep.error = resp.data.remark || 'TTpay transfer_status=3 (transfer failed)';
    await saveDevStore(devStore);
  }
  return record.ttpayAutoSweep;
}

async function getTtpayMerchantWalletAndDirectPayouts() {
  await syncFromMySql();
  const gateway = new JdpayGateway();
  let wallet = { balancePhp: null, referralsLeftPhp: 0, referralsLeftUsd: 0, frozenPhp: null, error: '' };
  try {
    const resp = await gateway.queryWallets();
    if (resp && resp.code === 0 && resp.data) {
      wallet = {
        ...wallet,
        balancePhp: Number((Number(resp.data.balance || 0) / 100).toFixed(2)),
        frozenPhp: resp.data.frozen_balance != null ? Number((Number(resp.data.frozen_balance) / 100).toFixed(2)) : null,
        error: '',
      };
    } else {
      wallet.error = resp?.message || 'Unable to query JDPay wallet.';
    }
  } catch (err) {
    wallet.error = err?.message || 'Unable to query JDPay wallet.';
  }

  // Compute total referral funds left in JDPay (excludes 2% payment fee and 5% developer fee)
  const isInstant = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  const instantPkgUids = new Set(
    (devStore.userPackages || [])
      .filter(
        (p) =>
          isInstant(p.paymentMethod) &&
          (p.status === 'active' || p.status === 'completed') &&
          Boolean(p.jdpayTradeNo || p.jdpayOutTradeNo)
      )
      .map((p) => p.uid)
  );
  const rateByUid = new Map(
    (devStore.userPackages || []).map((p) => [p.uid, Number(p.lockedRatePhp || devStore.settings?.phpRate || 58)])
  );
  let referralsLeftUsd = 0;
  let referralsLeftPhp = 0;
  for (const b of devStore.referralBonuses || []) {
    if (instantPkgUids.has(b.userPackageUid)) {
      const usd = Number(b.bonusUsd || 0);
      const rate = rateByUid.get(b.userPackageUid) || 58;
      referralsLeftUsd += usd;
      referralsLeftPhp += usd * rate;
    }
  }
  const defaultPhpRate = Number(devStore.settings?.phpRate || 58);
  let adminJdpayDepositsUsd = 0;
  let adminJdpayDepositsPhp = 0;
  for (const d of devStore.adminProfitDeposits || []) {
    const isJdpayDeposit =
      Boolean(d.jdpayOutTradeNo) || /\[JDPay\s+TRES-/i.test(String(d.note || ''));
    if (isJdpayDeposit) {
      const usd = Number(d.amountUsd || 0);
      const netPhp =
        Number(d.chargePhp || 0) > 0
          ? Number(d.chargePhp) / 1.02
          : usd * defaultPhpRate;
      adminJdpayDepositsUsd += usd;
      adminJdpayDepositsPhp += netPhp;
    }
  }
  const directOutPhp = (devStore.ttpayDirectPayouts || [])
    .filter((d) => d.status !== 'failed')
    .reduce((sum, d) => sum + Number(d.amountPhp || 0), 0);
  const jdpayWithdrawalsOutPhp = (devStore.withdrawals || [])
    .filter(
      (w) =>
        w.status === 'completed' &&
        (w.instantPayoutStatus === 'completed' ||
          Boolean(w.ttpayTransferId || w.jdpayTransferId || w.ttpayDisbursement?.outTradeNo) ||
          /\b(WDP-|JDPay)/i.test(String(w.referenceNote || '')))
    )
    .reduce((sum, w) => sum + Number(w.netPhp || w.netPayoutPhp || w.amountPhp || 0), 0);
  const computedReferralsLeftPhp = Math.max(
    0,
    Number((referralsLeftPhp + adminJdpayDepositsPhp - directOutPhp - jdpayWithdrawalsOutPhp).toFixed(2))
  );
  const auditBaseline = devStore.settings?.jdpayBalanceAudit || null;
  let effectiveLeftPhp = computedReferralsLeftPhp;
  if (auditBaseline && Number.isFinite(Number(auditBaseline.appliedBalancePhp)) && auditBaseline.appliedAt) {
    const baselineMs = new Date(auditBaseline.appliedAt).getTime();
    let deltaInPhp = 0;
    let deltaOutPhp = 0;
    for (const d of devStore.adminProfitDeposits || []) {
      const isJdpayDeposit =
        Boolean(d.jdpayOutTradeNo) || /\[JDPay\s+TRES-/i.test(String(d.note || ''));
      if (isJdpayDeposit && new Date(d.createdAt || 0).getTime() > baselineMs) {
        const netPhp =
          Number(d.chargePhp || 0) > 0
            ? Number(d.chargePhp) / 1.02
            : Number(d.amountUsd || 0) * defaultPhpRate;
        deltaInPhp += netPhp;
      }
    }
    for (const b of devStore.referralBonuses || []) {
      if (instantPkgUids.has(b.userPackageUid) && new Date(b.createdAt || 0).getTime() > baselineMs) {
        const rate = rateByUid.get(b.userPackageUid) || 58;
        deltaInPhp += Number(b.bonusUsd || 0) * rate;
      }
    }
    for (const d of devStore.ttpayDirectPayouts || []) {
      if (d.status !== 'failed' && new Date(d.createdAt || 0).getTime() > baselineMs) {
        deltaOutPhp += Number(d.amountPhp || 0);
      }
    }
    for (const w of devStore.withdrawals || []) {
      const isJdpayWd =
        w.status === 'completed' &&
        (w.instantPayoutStatus === 'completed' ||
          Boolean(w.ttpayTransferId || w.jdpayTransferId || w.ttpayDisbursement?.outTradeNo) ||
          /\b(WDP-|JDPay)/i.test(String(w.referenceNote || '')));
      const ts = new Date(w.approvedAt || w.createdAt || 0).getTime();
      if (isJdpayWd && ts > baselineMs) {
        deltaOutPhp += Number(w.netPhp || w.netPayoutPhp || w.amountPhp || 0);
      }
    }
    effectiveLeftPhp = Math.max(
      0,
      Number((Number(auditBaseline.appliedBalancePhp) + deltaInPhp - deltaOutPhp).toFixed(2))
    );
  }
  wallet.adminJdpayDepositsUsd = Number(adminJdpayDepositsUsd.toFixed(2));
  wallet.adminJdpayDepositsPhp = Number(adminJdpayDepositsPhp.toFixed(2));
  wallet.computedReferralsLeftPhp = computedReferralsLeftPhp;
  wallet.auditBaseline = auditBaseline;
  wallet.referralsLeftUsd = Number((effectiveLeftPhp / (defaultPhpRate || 58)).toFixed(2));
  wallet.referralsLeftPhp = effectiveLeftPhp;

  const items = [...(devStore.ttpayDirectPayouts || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return { wallet, items };
}

async function executeAdminDirectTtpayPayout({
  channel,
  accountName,
  accountNumber,
  amountPhp,
  note = '',
  actorUsername = 'admin',
  payoutNotifyUrl = '',
}) {
  await syncFromMySql();
  const cleanChannel = 'GCash';
  const cleanName = String(accountName || '').trim();
  const cleanNumber = String(accountNumber || '').trim();
  const cleanAmountPhp = Number(Number(amountPhp || 0).toFixed(2));
  const cleanNote = String(note || '').trim();

  if (channel && String(channel).trim().toLowerCase() !== 'gcash') {
    throw new Error('Admin direct withdrawal from TTpay only supports GCash.');
  }
  if (!cleanName || !cleanNumber) {
    throw new Error('GCash Account Holder Name and GCash Mobile Number are required.');
  }
  if (!Number.isFinite(cleanAmountPhp) || cleanAmountPhp < 100) {
    throw new Error('Minimum TTpay direct withdrawal is ₱100.00.');
  }

  const attempts = getTtpayChannelAttempts(cleanChannel);
  if (!attempts) {
    throw new Error('Selected channel is not supported for TTpay disbursement.');
  }

  const amountCents = Math.round(cleanAmountPhp * 100);
  const ttpayFeeCents = 600;
  const requiredCents = amountCents + ttpayFeeCents;

  const gateway = new JdpayGateway();
  const walletResp = await gateway.queryWallets();
  if (!walletResp || walletResp.code !== 0) {
    throw new Error(walletResp?.message || 'Unable to verify TTpay merchant wallet balance.');
  }
  const liveBalanceCents = Number(walletResp.data?.balance ?? 0);
  if (liveBalanceCents < requiredCents) {
    const availPhp = (liveBalanceCents / 100).toFixed(2);
    const reqPhp = (requiredCents / 100).toFixed(2);
    throw new Error(
      `Insufficient TTpay merchant balance. Available: ₱${availPhp}, Required: ₱${reqPhp} (includes ₱6.00 TTpay fee).`
    );
  }

  let payoutResp = null;
  let lastOutTradeNo = '';
  for (const attempt of attempts) {
    lastOutTradeNo = `DIR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const payload = {
      reference_id: crypto.randomUUID(),
      out_trade_no: lastOutTradeNo,
      amount: amountCents,
      bank_params: {
        account_name: cleanName,
        bank_type: attempt.bank_type,
        bank_code: attempt.bank_code,
        account_number: cleanNumber,
        mobile_number: cleanNumber,
      },
    };
    if (payoutNotifyUrl) {
      payload.notify_url = payoutNotifyUrl;
    }
    payoutResp = await gateway.createPayout(payload);
    if (!payoutResp || Number(payoutResp.code) !== 70001) {
      break;
    }
  }

  if (!payoutResp || payoutResp.code !== 0) {
    throw new Error(payoutResp?.message || 'TTpay rejected direct withdrawal.');
  }

  if (!Array.isArray(devStore.ttpayDirectPayouts)) {
    devStore.ttpayDirectPayouts = [];
  }
  const nowIso = new Date().toISOString();
  const tradeNo = payoutResp.data?.trade_no || payoutResp.data?.trade_2o || null;
  const entry = {
    id: `DIR-${Date.now().toString().slice(-6)}`,
    channel: cleanChannel,
    accountName: cleanName,
    accountNumber: cleanNumber,
    amountPhp: cleanAmountPhp,
    ttpayFeePhp: 6,
    outTradeNo: lastOutTradeNo,
    tradeNo,
    status: 'dispatched',
    note: cleanNote,
    actorUsername: String(actorUsername || 'admin'),
    createdAt: nowIso,
  };
  devStore.ttpayDirectPayouts.unshift(entry);
  await saveDevStore(devStore);
  return entry;
}

async function handleTtpayPayoutCallback(payload, receivedSign) {
  await syncFromMySql();
  const gateway = new JdpayGateway();
  if (receivedSign && !gateway.verifyCallback(payload, receivedSign)) {
    return { ok: false, reason: 'signature_mismatch' };
  }
  const outTradeNo = String(payload?.out_trade_no || '').trim();
  if (!outTradeNo) {
    return { ok: false, reason: 'missing_out_trade_no' };
  }
  const statusNum = Number(payload?.transfer_status ?? -1);
  const record = (devStore.userPackages || []).find(
    (p) => p.ttpayAutoSweep?.outTradeNo === outTradeNo
  );
  if (record) {
    if (statusNum === 2) {
      record.ttpayAutoSweep.status = 'completed';
      record.ttpayAutoSweep.completedAt = new Date().toISOString();
      record.ttpayAutoSweep.tradeNo = payload?.trade_no || record.ttpayAutoSweep.tradeNo;
      await saveDevStore(devStore);
    } else if (statusNum === 3) {
      record.ttpayAutoSweep.status = 'failed';
      record.ttpayAutoSweep.error = 'TTpay transfer_status=3 (transfer failed)';
      record.ttpayAutoSweep.failedAt = new Date().toISOString();
      await saveDevStore(devStore);
    }
    return { ok: true, status: record.ttpayAutoSweep.status };
  }

  // Also check member withdrawals disbursed via TTpay/JDPay
  const wd = (devStore.withdrawals || []).find(
    (w) => w.ttpayDisbursement?.outTradeNo === outTradeNo || `WDP-${w.id}` === outTradeNo
  );
  if (wd) {
    const nowIso = new Date().toISOString();
    if (statusNum === 2 || statusNum === 5) {
      wd.status = 'completed';
      wd.approvedAt = wd.approvedAt || nowIso;
      wd.instantPayoutStatus = 'completed';
      wd.jdpayTransferId = payload?.trade_no || payload?.order_id || wd.ttpayDisbursement?.tradeNo || outTradeNo;
      wd.ttpayDisbursement = {
        ...(wd.ttpayDisbursement || {}),
        status: 'completed',
        outTradeNo,
        completedAt: nowIso,
        tradeNo: wd.jdpayTransferId,
      };
      wd.lastDisbursementError = null;
      await saveDevStore(devStore);
    } else if (statusNum === 3) {
      // Bounce back to Pending so Admin can verify receiver details and re-approve
      wd.status = 'pending_approval';
      wd.approvedAt = null;
      wd.ttpayDisbursement.status = 'failed';
      wd.ttpayDisbursement.failedAt = nowIso;
      wd.lastDisbursementError = `TTpay transfer bounced back (receiver/account error, Trade ${payload?.trade_no || wd.ttpayDisbursement.tradeNo || outTradeNo}). Verify receiver details and re-approve.`;
      await saveDevStore(devStore);
    }
    return { ok: true, status: wd.ttpayDisbursement.status };
  }

  // Also check Admin direct TTpay withdrawals
  const dir = (devStore.ttpayDirectPayouts || []).find((d) => d.outTradeNo === outTradeNo);
  if (!dir) {
    return { ok: true, reason: 'not_found_ignored' };
  }
  const nowIso = new Date().toISOString();
  if (statusNum === 2) {
    dir.status = 'completed';
    dir.completedAt = nowIso;
    dir.tradeNo = payload?.trade_no || dir.tradeNo;
    await saveDevStore(devStore);
  } else if (statusNum === 3) {
    dir.status = 'failed';
    dir.failedAt = nowIso;
    dir.error = 'TTpay transfer_status=3 (transfer failed)';
    await saveDevStore(devStore);
  }
  return { ok: true, status: dir.status };
}

const inFlightTtpayVerifications = new Map();
const inFlightWithdrawalApprovals = new Map();

async function verifyAndApproveTtpayOrder(opts = {}) {
  const cleanOutTradeNo = String(opts?.outTradeNo || '').trim();
  if (!cleanOutTradeNo) {
    return { ok: false, verified: false, reason: 'missing_out_trade_no', message: 'Missing order reference.' };
  }
  if (inFlightTtpayVerifications.has(cleanOutTradeNo)) {
    return inFlightTtpayVerifications.get(cleanOutTradeNo);
  }
  const runPromise = verifyAndApproveTtpayOrderImpl({ ...opts, outTradeNo: cleanOutTradeNo }).finally(() => {
    inFlightTtpayVerifications.delete(cleanOutTradeNo);
  });
  inFlightTtpayVerifications.set(cleanOutTradeNo, runPromise);
  return runPromise;
}

async function verifyAndApproveTtpayOrderImpl({
  outTradeNo,
  username = null,
  callbackPayload = null,
  receivedSign = null,
  payoutNotifyUrl = '',
} = {}) {
  await syncFromMySql();
  const gateway = new JdpayGateway();
  const cleanOutTradeNo = String(outTradeNo || '').trim();
  if (!cleanOutTradeNo) {
    return { ok: false, verified: false, reason: 'missing_out_trade_no', message: 'Missing order reference.' };
  }

  // Layer 1: Verify callback payload when called from webhook
  if (callbackPayload) {
    if (!gateway.verifyCallback(callbackPayload, receivedSign)) {
      return { ok: false, verified: false, reason: 'signature_mismatch', message: 'Invalid callback payload.' };
    }
  }

  const isInstantMethod = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  let fromPendingQueue = true;
  let record = (devStore.pendingInstantOrders || []).find(
    (p) => isInstantMethod(p.paymentMethod) && (p.ttpayOutTradeNo === cleanOutTradeNo || p.paymentReference === cleanOutTradeNo)
  );
  if (!record) {
    fromPendingQueue = false;
    record = (devStore.userPackages || []).find(
      (p) => isInstantMethod(p.paymentMethod) && (p.ttpayOutTradeNo === cleanOutTradeNo || p.paymentReference === cleanOutTradeNo)
    );
  }
  if (!record) {
    return { ok: false, verified: false, reason: 'order_not_found', message: 'GCash Instant order not found.' };
  }
  if (username && String(record.username || '').toLowerCase() !== String(username).trim().toLowerCase()) {
    return { ok: false, verified: false, reason: 'forbidden', message: 'Order does not belong to this user.' };
  }

  // Layer 2: Strict Idempotency — already verified and activated
  if (record.ttpayVerified === true || record.status !== 'pending_approval') {
    return {
      ok: true,
      verified: record.ttpayVerified === true || record.status === 'active' || record.status === 'completed',
      alreadyVerified: true,
      tradeStatus: 1,
      status: record.status,
      item: record,
    };
  }

  // Layer 3: Mandatory Server-to-Server Live Query with JDPay (/api/query) before approving
  const queryResp = await gateway.queryOrder({
    order_id: cleanOutTradeNo,
  });

  if (!queryResp || queryResp.status === undefined) {
    return {
      ok: false,
      verified: false,
      reason: 'gateway_query_failed',
      message: queryResp?.message || 'Unable to verify payment status with JDPay.',
      status: record.ttpayStatus || 'pending',
    };
  }

  const jdStatus = String(queryResp.status);
  if (jdStatus === '3') {
    record.ttpayStatus = 'cancelled';
    await saveDevStore(devStore);
    return {
      ok: false,
      verified: false,
      reason: 'cancelled',
      tradeStatus: 2,
      status: 'cancelled',
      message: 'Payment failed or was cancelled.',
    };
  }

  if (jdStatus !== '5') {
    return {
      ok: false,
      verified: false,
      reason: 'not_paid_yet',
      tradeStatus: 0,
      status: 'pending',
      message: 'Payment is not yet confirmed as paid by JDPay.',
    };
  }

  // Layer 4: Strict Amount Verification (prevent underpayment / spoofed partial payment)
  const expectedPhp = Number(record.ttpayChargePhp || 0);
  const queryPaidPhp = Number(queryResp.amount || 0);
  if (expectedPhp <= 0 || queryPaidPhp <= 0 || queryPaidPhp < expectedPhp - 1) {
    return {
      ok: false,
      verified: false,
      reason: 'amount_mismatch',
      tradeStatus: 0,
      status: 'pending',
      message: 'Verified payment amount does not match required deposit total.',
    };
  }

  // All strict JDPay checks passed -> move into userPackages if pending and activate Day 1
  if (fromPendingQueue) {
    devStore.pendingInstantOrders = (devStore.pendingInstantOrders || []).filter(
      (p) => p.ttpayOutTradeNo !== cleanOutTradeNo
    );
    devStore.userPackages.unshift(record);
  }

  record.ttpayVerified = true;
  record.ttpayStatus = 'paid';
  record.ttpayTradeNo = queryResp.order_id || cleanOutTradeNo;
  record.ttpayVerifiedAt = new Date().toISOString();
  record.ttpayQuerySnapshot = {
    jdpay_status: jdStatus,
    amount_php: queryPaidPhp,
    order_id: record.ttpayTradeNo,
  };

  const approved = await approvePendingPackage(record.uid);
  const autoSweep = await executeTtpayAutoSweepForPackage(approved || record, payoutNotifyUrl);
  return {
    ok: true,
    verified: true,
    alreadyVerified: false,
    tradeStatus: 1,
    status: approved?.status || 'active',
    autoSweep,
    item: approved || record,
  };
}

async function syncUserPendingTtpayOrders(username) {
  await syncFromMySql();
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!cleanUser) return { checked: 0, activated: 0 };

  const isInstant = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  const pending = [
    ...(devStore.pendingInstantOrders || []),
    ...(devStore.userPackages || []),
  ].filter(
    (p) =>
      String(p.username || '').toLowerCase() === cleanUser &&
      isInstant(p.paymentMethod) &&
      p.status === 'pending_approval' &&
      p.ttpayOutTradeNo
  );

  let activated = 0;
  for (const p of pending.slice(0, 10)) {
    const res = await verifyAndApproveTtpayOrder({ outTradeNo: p.ttpayOutTradeNo, username: cleanUser });
    if (res.verified && !res.alreadyVerified) {
      activated++;
    }
  }
  return { checked: pending.length, activated };
}

async function getAdminDeposits(statusFilter = 'all') {
  await syncFromMySql();
  const allWds = Array.isArray(devStore.withdrawals) ? devStore.withdrawals : [];
  const items = [...devStore.userPackages]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(({ receiptImage, ...rest }) => ({
      ...rest,
      hasReceipt: Boolean(receiptImage),
      withdrawals: allWds.filter((w) => w.packageUid === rest.uid),
    }));
  if (!statusFilter || statusFilter === 'all') return items;
  return items.filter((p) => p.status === statusFilter);
}

async function getAdminDepositReceipt(uid) {
  await syncFromMySql();
  const item = devStore.userPackages.find((p) => p.uid === uid);
  let receiptImage = item?.receiptImage || null;
  if (!receiptImage && dbDriver === 'mysql') {
    const pool = getPool();
    if (pool) {
      const [rows] = await pool.execute(
        'SELECT receipt_image FROM user_packages WHERE uid = ? LIMIT 1',
        [uid]
      );
      if (rows[0]?.receipt_image) {
        receiptImage = rows[0].receipt_image;
      } else {
        const [kvRows] = await pool.execute(
          "SELECT store_value FROM vaultx_kv_store WHERE store_key = 'packages_store' LIMIT 1"
        );
        if (kvRows[0]?.store_value) {
          const parsed = parseJsonSafe(kvRows[0].store_value, null);
          const kvMatch = (parsed?.userPackages || []).find((p) => p && p.uid === uid);
          if (kvMatch?.receiptImage) {
            receiptImage = kvMatch.receiptImage;
          }
        }
      }
    }
  }
  if (!item && !receiptImage) return null;
  return { uid: item?.uid || uid, receiptImage };
}

async function rejectPendingPackage(uid, reason = 'Invalid or unverified payment proof.') {
  
  const record = devStore.userPackages.find((p) => p.uid === uid);
  if (!record || record.status !== 'pending_approval') return null;
  record.status = 'rejected';
  record.rejectionReason = String(reason || 'Invalid payment proof.');
  record.rejectedAt = new Date().toISOString();
  await saveDevStore(devStore);
  return record;
}

async function simulateNextDay(uid) {
  await syncFromMySql();
  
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
  if (!['USDT TRC20', 'GCash', 'GoTyme'].includes(method)) {
    return {
      ok: false,
      message: 'Withdrawals are limited to USDT TRC20, GCash, or GoTyme.',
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
  if (method === 'GoTyme') {
    if (!accounts.gotymeAccount) {
      return {
        ok: false,
        message: 'Please configure your GoTyme Bank receiving account in Account Settings before withdrawing.',
      };
    }
    const formatted = accounts.gotymeName
      ? `${accounts.gotymeAccount} (${accounts.gotymeName})`
      : accounts.gotymeAccount;
    return { ok: true, method, account: formatted };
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

async function resolveWithdrawalPhpRate(rateLockId) {
  if (rateLockId) {
    const lock = rateLocks.get(String(rateLockId));
    if (!lock || Date.now() > lock.expiresAtMs) {
      return {
        ok: false,
        message: 'The 5-minute locked USDT/PHP rate has expired. Please refresh the rate lock and try again.',
      };
    }
    return {
      ok: true,
      phpRate: Number(lock.ratePhp),
      rateSource: lock.source || 'Live USDT/PHP',
      rateLockedAt: lock.lockedAt,
    };
  }
  const live = await fetchLiveUsdtPhpRate();
  return {
    ok: true,
    phpRate: Number(live.ratePhp),
    rateSource: live.source,
    rateLockedAt: new Date().toISOString(),
  };
}

function computeWithdrawalFees(amountUsd, phpRate) {
  const grossUsd = Number(amountUsd || 0);
  const rate = Number(phpRate || 58);
  const feePct = 5;
  const fixedFeePhp = 50;
  const feeUsd = Number((grossUsd * (feePct / 100)).toFixed(2));
  const grossPhp = Number((grossUsd * rate).toFixed(2));
  const chargePhp = Number((grossPhp * (feePct / 100)).toFixed(2));
  const totalFeePhp = Number((chargePhp + fixedFeePhp).toFixed(2));
  const netPhp = Math.max(0, Number((grossPhp - totalFeePhp).toFixed(2)));
  const netUsd = Math.max(0, Number((netPhp / rate).toFixed(2)));
  return {
    feePct,
    feeUsd,
    feePhp: fixedFeePhp,
    totalFeePhp,
    grossPhp,
    netPhp,
    netUsd,
  };
}

function syncPendingWithdrawalFees() {
  if (!Array.isArray(devStore.withdrawals) || devStore.withdrawals.length === 0) return false;
  const fallbackRate = Number(devStore.settings?.phpRate || 58);
  let changed = false;
  for (const w of devStore.withdrawals) {
    if (w.status !== 'pending_approval') continue;
    const rate = Number(w.phpRate || fallbackRate);
    const fees = computeWithdrawalFees(w.amountUsd, rate);
    if (
      Number(w.feePct) !== fees.feePct ||
      Number(w.feePhp) !== fees.feePhp ||
      Number(w.netPhp) !== fees.netPhp ||
      Number(w.netUsd) !== fees.netUsd
    ) {
      w.feePct = fees.feePct;
      w.feeUsd = fees.feeUsd;
      w.feePhp = fees.feePhp;
      w.totalFeePhp = fees.totalFeePhp;
      w.grossPhp = fees.grossPhp;
      w.netPhp = fees.netPhp;
      w.netUsd = fees.netUsd;
      changed = true;
    }
  }
  if (changed) saveDevStore(devStore);
  return changed;
}

const inFlightPackageWithdrawals = new Map();
const inFlightReferralWithdrawals = new Map();
const inFlightWithdrawalRejects = new Map();

function computeMaxAllowedAvailableProfit(pkg) {
  if (!pkg) return 0;
  const totalEarned = Number(pkg.totalEarnedUsd || 0);
  const nonRejectedWithdrawn = (devStore.withdrawals || [])
    .filter((w) => w.type !== 'referral' && w.packageUid === pkg.uid && w.status !== 'rejected')
    .reduce((sum, w) => sum + Number(w.amountUsd || 0), 0);
  return Math.max(0, Number((totalEarned - nonRejectedWithdrawn).toFixed(2)));
}

async function withdrawPackageProfit(uid, opts = {}) {
  const key = String(uid || '').trim();
  if (inFlightPackageWithdrawals.has(key)) {
    return { ok: false, message: 'A withdrawal request for this package is already in progress.' };
  }
  const runPromise = withdrawPackageProfitImpl(uid, opts).finally(() => {
    inFlightPackageWithdrawals.delete(key);
  });
  inFlightPackageWithdrawals.set(key, runPromise);
  return runPromise;
}

async function withdrawPackageProfitImpl(uid, { payoutMethod = 'USDT TRC20', otp = '', rateLockId = '' } = {}) {
  await syncFromMySql();
  if (devStore.settings?.withdrawalsEnabled === false) {
    throw new Error('Withdrawals are currently disabled by the administrator.');
  }
  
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
  // Consume OTP immediately to prevent concurrent replay
  await userRepo.updateOtp(otpCheck.user.email, null, null);

  // Enforce strict mathematical balance integrity (prevents inflated/race-condition balances)
  const maxAllowed = computeMaxAllowedAvailableProfit(record);
  if (Number(record.availableProfitUsd || 0) > maxAllowed + 0.01) {
    record.availableProfitUsd = maxAllowed;
    await saveDevStore(devStore);
    return {
      ok: false,
      message: `Balance integrity check triggered: withdrawable balance exceeded earned profit and was corrected to $${maxAllowed.toFixed(2)}. Please retry if eligible.`,
    };
  }

  const payout = await resolveConfiguredPayout(record.username, payoutMethod);
  if (!payout.ok) return payout;

  const minWithdraw = resolveEffectiveMinWithdraw(record);
  if (record.availableProfitUsd < minWithdraw) {
    return {
      ok: false,
      message: `Minimum withdrawal is $${minWithdraw.toFixed(2)}. Available: $${record.availableProfitUsd.toFixed(2)}.`,
    };
  }

  const rateInfo = await resolveWithdrawalPhpRate(rateLockId);
  if (!rateInfo.ok) return rateInfo;

  const withdrawn = Math.min(Number(record.availableProfitUsd || 0), maxAllowed);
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
  const phpRate = rateInfo.phpRate;
  const fees = computeWithdrawalFees(withdrawn, phpRate);

  const entry = {
    id: `WD-${Date.now().toString().slice(-6)}`,
    username: record.username,
    packageUid: record.uid,
    packageName: record.packageName,
    amountUsd: withdrawn,
    payoutMethod: payout.method,
    payoutAccount: payout.account,
    feePct: fees.feePct,
    feeUsd: fees.feeUsd,
    feePhp: fees.feePhp,
    totalFeePhp: fees.totalFeePhp,
    grossPhp: fees.grossPhp,
    netPhp: fees.netPhp,
    netUsd: fees.netUsd,
    phpRate,
    rateSource: rateInfo.rateSource,
    rateLockedAt: rateInfo.rateLockedAt,
    status: 'pending_approval',
    previousRate,
    resetRate: record.currentRate,
    createdAt: new Date().toISOString(),
  };
  devStore.withdrawals.unshift(entry);
  await saveDevStore(devStore);
  return { ok: true, withdrawn, item: entry, record };
}

async function getJdpayBalanceAudit() {
  const { wallet } = await getTtpayMerchantWalletAndDirectPayouts();
  const defaultPhpRate = Number(devStore.settings?.phpRate || 58);
  const auditBaseline = devStore.settings?.jdpayBalanceAudit || null;
  const excludedSet = new Set(Array.isArray(auditBaseline?.excludedRecordIds) ? auditBaseline.excludedRecordIds : []);

  const isInstant = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  const instantPkgUids = new Set(
    (devStore.userPackages || [])
      .filter(
        (p) =>
          isInstant(p.paymentMethod) &&
          (p.status === 'active' || p.status === 'completed') &&
          Boolean(p.jdpayTradeNo || p.jdpayOutTradeNo)
      )
      .map((p) => p.uid)
  );
  const rateByUid = new Map(
    (devStore.userPackages || []).map((p) => [p.uid, Number(p.lockedRatePhp || defaultPhpRate)])
  );

  const records = [];

  // 1. Admin JDPay Treasury Deposits
  for (const d of devStore.adminProfitDeposits || []) {
    const isJdpayDeposit =
      Boolean(d.jdpayOutTradeNo) || /\[JDPay\s+TRES-/i.test(String(d.note || ''));
    if (!isJdpayDeposit) continue;
    const usd = Number(d.amountUsd || 0);
    const netPhp =
      Number(d.chargePhp || 0) > 0
        ? Number((Number(d.chargePhp) / 1.02).toFixed(2))
        : Number((usd * defaultPhpRate).toFixed(2));
    const id = `ADM-${d.id}`;
    records.push({
      id,
      type: 'admin_deposit',
      direction: 'in',
      label: `Admin Treasury Deposit (${d.note || 'JDPay'})`,
      actor: `@${d.adminUsername || 'admin'}`,
      reference: d.jdpayOutTradeNo || d.id,
      amountUsd: Number(usd.toFixed(2)),
      amountPhp: netPhp,
      createdAt: d.createdAt || new Date().toISOString(),
      selected: !excludedSet.has(id),
    });
  }

  // 2. Member Instant JDPay Referral Pool
  for (const b of devStore.referralBonuses || []) {
    if (!instantPkgUids.has(b.userPackageUid)) continue;
    const usd = Number(b.bonusUsd || 0);
    const rate = rateByUid.get(b.userPackageUid) || defaultPhpRate;
    const id = `REF-${b.id}`;
    records.push({
      id,
      type: 'referral_inflow',
      direction: 'in',
      label: `Referral Bonus L${b.level || 1} (@${b.beneficiaryUsername || 'member'})`,
      actor: `@${b.sourceUsername || 'member'}`,
      reference: b.userPackageUid || b.id,
      amountUsd: Number(usd.toFixed(2)),
      amountPhp: Number((usd * rate).toFixed(2)),
      createdAt: b.createdAt || new Date().toISOString(),
      selected: !excludedSet.has(id),
    });
  }

  // 3. Member Withdrawals (completed)
  for (const w of devStore.withdrawals || []) {
    if (w.status !== 'completed') continue;
    const isJdpayWd =
      w.instantPayoutStatus === 'completed' ||
      Boolean(w.ttpayTransferId || w.jdpayTransferId || w.ttpayDisbursement?.outTradeNo) ||
      /\b(WDP-|JDPay)/i.test(String(w.referenceNote || ''));
    const isPhpChannel = /gcash|maya|gotyme/i.test(String(w.payoutMethod || ''));
    if (!isJdpayWd && !isPhpChannel) continue;
    const netPhp = Number(w.netPhp || w.netPayoutPhp || w.amountPhp || 0);
    if (netPhp <= 0) continue;
    const id = `WD-${w.id}`;
    const defaultSelected = auditBaseline ? !excludedSet.has(id) && (isJdpayWd || (auditBaseline.includedRecordIds || []).includes(id)) : isJdpayWd;
    records.push({
      id,
      type: 'member_withdrawal',
      direction: 'out',
      label: `Withdrawal @${w.username} (${w.payoutMethod || 'PHP'})${isJdpayWd ? ' • JDPay' : ' • Manual'}`,
      actor: `@${w.username || 'member'}`,
      reference: w.jdpayTransferId || w.ttpayDisbursement?.outTradeNo || w.referenceNote || w.id,
      amountUsd: Number(Number(w.amountUsd || 0).toFixed(2)),
      amountPhp: Number(netPhp.toFixed(2)),
      createdAt: w.approvedAt || w.createdAt || new Date().toISOString(),
      isJdpayWd,
      selected: defaultSelected,
    });
  }

  // 4. Master Admin Direct JDPay Payouts
  for (const d of devStore.ttpayDirectPayouts || []) {
    if (d.status === 'failed') continue;
    const php = Number(d.amountPhp || 0);
    if (php <= 0) continue;
    const id = `DIR-${d.id || d.outTradeNo}`;
    records.push({
      id,
      type: 'direct_payout',
      direction: 'out',
      label: `Direct JDPay Payout (${d.accountName || d.channel || 'GCash'})`,
      actor: `@${d.actorUsername || 'master'}`,
      reference: d.outTradeNo || d.tradeNo || d.id,
      amountUsd: Number((php / defaultPhpRate).toFixed(2)),
      amountPhp: Number(php.toFixed(2)),
      createdAt: d.createdAt || new Date().toISOString(),
      selected: !excludedSet.has(id),
    });
  }

  records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    wallet,
    phpRate: defaultPhpRate,
    auditBaseline,
    records,
  };
}

async function applyJdpayBalanceAudit({
  includedRecordIds = [],
  excludedRecordIds = [],
  appliedBalancePhp = 0,
  totalInPhp = 0,
  totalOutPhp = 0,
  note = '',
  actorUsername = 'master',
} = {}) {
  await syncFromMySql();
  const bal = Math.max(0, Number(Number(appliedBalancePhp || 0).toFixed(2)));
  if (!devStore.settings) devStore.settings = { ...DEFAULT_SETTINGS };
  devStore.settings.jdpayBalanceAudit = {
    appliedBalancePhp: bal,
    includedRecordIds: Array.isArray(includedRecordIds) ? includedRecordIds : [],
    excludedRecordIds: Array.isArray(excludedRecordIds) ? excludedRecordIds : [],
    totalInPhp: Number(Number(totalInPhp || 0).toFixed(2)),
    totalOutPhp: Number(Number(totalOutPhp || 0).toFixed(2)),
    note: String(note || 'Master Admin JDPay Balance Audit').trim(),
    appliedBy: String(actorUsername || 'master'),
    appliedAt: new Date().toISOString(),
  };
  await saveDevStore(devStore);
  const { wallet } = await getTtpayMerchantWalletAndDirectPayouts();
  return {
    ok: true,
    wallet,
    auditBaseline: devStore.settings.jdpayBalanceAudit,
  };
}

async function getAdminWithdrawals(statusFilter = 'all') {
  await syncFromMySql();
  syncPendingWithdrawalFees();

  const items = [...(devStore.withdrawals || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  if (!statusFilter || statusFilter === 'all') return items;
  return items.filter((w) => (w.status || 'completed') === statusFilter);
}

async function approveWithdrawal(id, opts = {}) {
  const key = String(id || '').trim();
  if (inFlightWithdrawalApprovals.has(key)) {
    return inFlightWithdrawalApprovals.get(key);
  }
  const runPromise = approveWithdrawalImpl(id, opts).finally(() => {
    inFlightWithdrawalApprovals.delete(key);
  });
  inFlightWithdrawalApprovals.set(key, runPromise);
  return runPromise;
}

async function approveWithdrawalImpl(id, { receiptImage = null, referenceNote = '', disbursementMode = '', payoutNotifyUrl = '' } = {}) {
  await syncFromMySql();
  syncPendingWithdrawalFees();
  let item = (devStore.withdrawals || []).find((w) => w.id === id);
  if (!item || (item.status && item.status !== 'pending_approval')) {
    return { ok: false, notFound: true, message: 'Pending withdrawal not found.' };
  }

  const nowIso = new Date().toISOString();
  const attempts = getTtpayChannelAttempts(item.payoutMethod);
  const instantWithdrawalEnabled = Boolean(devStore.settings?.ttpayInstantWithdrawalEnabled);
  const requestedMode = String(disbursementMode || '').toLowerCase();
  const isJdpayRequested = requestedMode === 'jdpay' || requestedMode === 'ttpay';

  if (isJdpayRequested && !instantWithdrawalEnabled) {
    return {
      ok: false,
      message: 'JDPay Instant Withdrawal is currently disabled in Payment Gateway settings. Choose Manual Withdrawal or enable it first.',
      item,
    };
  }
  if (isJdpayRequested && !attempts) {
    return {
      ok: false,
      message: `${item.payoutMethod} is not supported by JDPay Instant Withdrawal. Please use Manual Withdrawal.`,
      item,
    };
  }

  const shouldUseTtpay =
    requestedMode === 'manual'
      ? false
      : isJdpayRequested
        ? Boolean(attempts)
        : Boolean(attempts && instantWithdrawalEnabled);

  if (shouldUseTtpay) {
    // Verify JDPay funds: live wallet when test toggle is enabled, otherwise VaultX net funds left
    const { wallet: vaultxJdpayWallet } = await getTtpayMerchantWalletAndDirectPayouts();
    // Re-bind item from devStore.withdrawals because getTtpayMerchantWalletAndDirectPayouts() calls syncFromMySql()
    // which replaces devStore.withdrawals with fresh objects.
    syncPendingWithdrawalFees();
    item = (devStore.withdrawals || []).find((w) => w.id === id);
    if (!item || (item.status && item.status !== 'pending_approval')) {
      return { ok: false, notFound: true, message: 'Pending withdrawal not found.' };
    }
    const useLiveWallet = Boolean(devStore.settings?.useLiveJdpayWalletForWithdrawals);
    const availVaultxPhp = useLiveWallet
      ? Number(vaultxJdpayWallet?.balancePhp || 0)
      : Number(vaultxJdpayWallet?.referralsLeftPhp || 0);
    const reqNetPhp = Number(item.netPhp || item.netPayoutPhp || 0);
    if (reqNetPhp <= 0 || availVaultxPhp < reqNetPhp) {
      return {
        ok: false,
        message: `Insufficient ${useLiveWallet ? 'Live JDPay Wallet' : 'VaultX funds left in JDPay'} (₱${availVaultxPhp.toFixed(2)}) for this ₱${reqNetPhp.toFixed(2)} withdrawal. Please use Manual Withdrawal.`,
        item,
      };
    }

    if (
      item.ttpayDisbursement &&
      ['dispatched', 'completed'].includes(item.ttpayDisbursement.status)
    ) {
      item.status = 'completed';
      item.approvedAt = item.approvedAt || nowIso;
      await saveDevStore(devStore);
      return { ok: true, item };
    }

    const netPhp = Number(item.netPhp || 0);
    const netCents = Math.round(netPhp * 100);
    // TTpay charges ₱6.00 (600 centavos) per transfer, taken from the ₱50 withdrawal fee
    const ttpayFeeCents = 600;
    const requiredCents = netCents + ttpayFeeCents;

    if (netCents < 100) {
      item.lastDisbursementError = 'Net PHP payout after -5% and -₱50 fee must be at least ₱1.00.';
      item.lastDisbursementAttemptAt = nowIso;
      await saveDevStore(devStore);
      return { ok: false, message: item.lastDisbursementError, item };
    }

    const { accountNumber, accountName } = parsePayoutAccountDetails(item.payoutAccount, item.username);
    if (!accountNumber) {
      item.lastDisbursementError = 'Missing receiver account number. Cannot disburse via TTpay.';
      item.lastDisbursementAttemptAt = nowIso;
      await saveDevStore(devStore);
      return { ok: false, message: item.lastDisbursementError, item };
    }

    const gateway = new JdpayGateway();
    // Anti-double-payout guard: always query JDPay for WDP-<id> before calling createPayout
    const existingOutTradeNo = item.ttpayDisbursement?.outTradeNo || `WDP-${item.id}`;
    try {
      const prevQuery = await gateway.queryOrder({ order_id: existingOutTradeNo });
      const prevSt = String(prevQuery?.status ?? '').trim();
      if (['1', '2', '4', '5'].includes(prevSt)) {
        item.ttpayDisbursement = {
          ...(item.ttpayDisbursement || {}),
          status: prevSt === '5' ? 'completed' : 'dispatched',
          outTradeNo: existingOutTradeNo,
          tradeNo: prevQuery?.order_id || existingOutTradeNo,
          verifiedAt: nowIso,
        };
        item.instantPayoutStatus = 'completed';
        item.jdpayTransferId = prevQuery?.order_id || existingOutTradeNo;
        item.lastDisbursementError = null;
        item.status = 'completed';
        item.approvedAt = item.approvedAt || nowIso;
        if (receiptImage) item.receiptImage = receiptImage;
        if (String(referenceNote || '').trim()) item.referenceNote = String(referenceNote).trim();
        await saveDevStore(devStore);
        return { ok: true, item };
      }
    } catch {
      // continue if order does not exist on JDPay yet
    }

    // Strict live balance check before disbursement
    const walletResp = await gateway.queryWallets();
    if (!walletResp || walletResp.code !== 0) {
      item.lastDisbursementError =
        walletResp?.message || 'Unable to verify TTpay merchant balance. Withdrawal remains Pending.';
      item.lastDisbursementAttemptAt = nowIso;
      await saveDevStore(devStore);
      return { ok: false, message: item.lastDisbursementError, item };
    }

    const liveBalanceCents = Number(walletResp.data?.balance ?? 0);
    if (liveBalanceCents < requiredCents) {
      const availPhp = (liveBalanceCents / 100).toFixed(2);
      const reqPhp = (requiredCents / 100).toFixed(2);
      item.lastDisbursementError = `Insufficient TTpay funds for ${item.id}. Available: ₱${availPhp}, Required: ₱${reqPhp} (₱${netPhp.toFixed(2)} payout + ₱6.00 TTpay fee from the ₱50 fee). Remains Pending for re-approval.`;
      item.lastDisbursementAttemptAt = nowIso;
      await saveDevStore(devStore);
      return { ok: false, insufficientFunds: true, message: item.lastDisbursementError, item };
    }

    // Use deterministic order_id (WDP-<id>) so JDPay itself prevents any duplicate disbursement
    const deterministicOutTradeNo = `WDP-${item.id}`;
    item.ttpayDisbursement = {
      status: 'dispatching',
      outTradeNo: deterministicOutTradeNo,
      netPhp,
      ttpayFeePhp: 6,
      netCents,
      dispatchedAt: nowIso,
    };
    await saveDevStore(devStore);

    let payoutResp = null;
    const lastOutTradeNo = deterministicOutTradeNo;
    for (const attempt of attempts) {
      const payload = {
        reference_id: crypto.randomUUID(),
        out_trade_no: lastOutTradeNo,
        amount: netCents,
        bank_params: {
          account_name: accountName,
          bank_type: attempt.bank_type,
          bank_code: attempt.bank_code,
          account_number: accountNumber,
          mobile_number: accountNumber,
        },
      };
      if (payoutNotifyUrl) {
        payload.notify_url = payoutNotifyUrl;
      }
      payoutResp = await gateway.createPayout(payload);
      if (!payoutResp || Number(payoutResp.code) !== 70001) {
        break;
      }
    }

    // Fallback live verification: if createPayout returned non-zero, double-check with JDPay /api/query
    // before treating it as failed so a successful payout NEVER stays pending or gets doubled.
    if (!payoutResp || payoutResp.code !== 0) {
      try {
        const verifyResp = await gateway.queryOrder({ order_id: lastOutTradeNo });
        const vSt = String(verifyResp?.status ?? '').trim();
        if (['1', '2', '4', '5'].includes(vSt)) {
          payoutResp = {
            code: 0,
            status: vSt,
            message: verifyResp?.message || 'Verified via JDPay query',
            data: { trade_no: verifyResp?.order_id || lastOutTradeNo },
          };
        }
      } catch {
        // keep original payoutResp error
      }
    }

    if (!payoutResp || payoutResp.code !== 0) {
      const errDetail =
        Number(payoutResp?.code) === 70001 && netCents < 10000
          ? `TTpay Instant Withdraw requires at least ₱100.00 net payout (this request is ₱${netPhp.toFixed(2)}). Please approve using Manual Payout.`
          : `JDPay disbursement failed: ${payoutResp?.message || 'Gateway rejected payout'}. Withdrawal bounced back to Pending for re-approval.`;
      item.ttpayDisbursement = {
        ...item.ttpayDisbursement,
        status: 'failed',
      };
      item.lastDisbursementError = errDetail;
      item.lastDisbursementAttemptAt = nowIso;
      await saveDevStore(devStore);
      return { ok: false, gatewayRejected: true, message: item.lastDisbursementError, item };
    }

    const tradeNo = payoutResp.data?.trade_no || payoutResp.data?.trade_2o || lastOutTradeNo;
    item.ttpayDisbursement = {
      status: String(payoutResp.status) === '5' ? 'completed' : 'dispatched',
      outTradeNo: lastOutTradeNo,
      tradeNo,
      netPhp,
      ttpayFeePhp: 6,
      netCents,
      dispatchedAt: nowIso,
    };
    item.instantPayoutStatus = 'completed';
    item.jdpayTransferId = tradeNo;
    item.lastDisbursementError = null;
  }

  item.status = 'completed';
  item.approvedAt = nowIso;
  if (receiptImage) item.receiptImage = receiptImage;
  if (String(referenceNote || '').trim()) item.referenceNote = String(referenceNote).trim();
  await saveDevStore(devStore);
  return { ok: true, item };
}

async function rejectWithdrawal(id, reason = '') {
  const key = String(id || '').trim();
  if (inFlightWithdrawalRejects.has(key)) {
    return inFlightWithdrawalRejects.get(key);
  }
  const runPromise = rejectWithdrawalImpl(id, reason).finally(() => {
    inFlightWithdrawalRejects.delete(key);
  });
  inFlightWithdrawalRejects.set(key, runPromise);
  return runPromise;
}

async function rejectWithdrawalImpl(id, reason = '') {
  await syncFromMySql();
  
  const item = (devStore.withdrawals || []).find((w) => w.id === id);
  if (!item || (item.status && item.status !== 'pending_approval')) return null;
  item.status = 'rejected';
  item.rejectedAt = new Date().toISOString();
  item.rejectionReason = reason || 'Rejected by Admin';

  // Refund package availableProfitUsd if this was a package withdrawal, clamped to earned profit
  if (item.type !== 'referral' && item.packageUid) {
    const pkg = devStore.userPackages.find((p) => p.uid === item.packageUid);
    if (pkg) {
      const maxAllowed = computeMaxAllowedAvailableProfit(pkg);
      const nextAvail = Number((Number(pkg.availableProfitUsd || 0) + Number(item.amountUsd || 0)).toFixed(2));
      pkg.availableProfitUsd = Math.min(nextAvail, maxAllowed);
    }
  }

  await saveDevStore(devStore);
  return item;
}

async function updatePlatformSettings({
  incrementDays,
  maxEarningPct,
  minWithdrawUsd,
  minReferralWithdrawUsd,
  cryptoWalletAddress,
  phpRate,
  holidayBannerEnabled,
  holidayBannerTitle,
  holidayBannerMessage,
}) {
  await syncFromMySql();
  if (incrementDays !== undefined) devStore.settings.incrementDays = Math.max(1, Number(incrementDays));
  if (maxEarningPct !== undefined) devStore.settings.maxEarningPct = Math.max(100, Number(maxEarningPct));
  if (minWithdrawUsd !== undefined) devStore.settings.minWithdrawUsd = Math.max(0, Number(minWithdrawUsd));
  if (minReferralWithdrawUsd !== undefined) devStore.settings.minReferralWithdrawUsd = Math.max(0, Number(minReferralWithdrawUsd));
  if (cryptoWalletAddress !== undefined && String(cryptoWalletAddress).trim()) {
    devStore.settings.cryptoWalletAddress = String(cryptoWalletAddress).trim();
  }
  if (phpRate !== undefined) devStore.settings.phpRate = Math.max(1, Number(phpRate));
  if (holidayBannerEnabled !== undefined) {
    devStore.settings.holidayBannerEnabled = Boolean(holidayBannerEnabled);
  }
  if (holidayBannerTitle !== undefined) {
    devStore.settings.holidayBannerTitle =
      String(holidayBannerTitle || '').trim() || 'Holiday Notice';
  }
  if (holidayBannerMessage !== undefined) {
    devStore.settings.holidayBannerMessage =
      String(holidayBannerMessage || '').trim() ||
      'Today is a holiday. Scheduled accruals, deposit reviews, and payout processing may follow holiday hours.';
  }
  await saveDevStore(devStore);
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
  allowCustomAmount,
  minAmountUsd,
  maxAmountUsd,
  hasLimitedSlots,
  maxSlots,
  manipulatedUsedSlots,
  hasPeriodLimit,
  periodStart,
  periodEnd,
}) {
  const slug = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug || devStore.packages.some((p) => p.slug === slug)) {
    throw new Error('A package with this name already exists.');
  }

  const useCustomAmt = Boolean(allowCustomAmount);
  const minAmt = useCustomAmt ? Number(minAmountUsd) : null;
  const maxAmt = useCustomAmt ? Number(maxAmountUsd) : null;
  if (useCustomAmt) {
    if (!Number.isFinite(minAmt) || minAmt <= 0 || !Number.isFinite(maxAmt) || maxAmt < minAmt) {
      throw new Error('Custom amount min and max must be valid positive numbers (max >= min).');
    }
  }

  const useSlots = Boolean(hasLimitedSlots);
  const slotsCap = useSlots ? Math.floor(Number(maxSlots)) : null;
  if (useSlots && (!Number.isFinite(slotsCap) || slotsCap < 1)) {
    throw new Error('Limited slots must be at least 1.');
  }

  const usePeriod = Boolean(hasPeriodLimit);
  if (usePeriod) {
    if (!periodStart || !periodEnd) {
      throw new Error('Start date and end date are required when Period Limit is enabled.');
    }
    if (new Date(periodEnd) < new Date(periodStart)) {
      throw new Error('Period end date must be on or after start date.');
    }
  }

  const nextId = devStore.packages.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
  const useCustom = Boolean(hasCustomRules);
  const newPkg = {
    id: nextId,
    slug,
    name: String(name).trim(),
    priceUsd: useCustomAmt ? Number(priceUsd || minAmt) : Number(priceUsd),
    startingRate: Number(startingRate),
    maxRate: Number(maxRate),
    incrementDays: Math.max(1, Number(incrementDays ?? devStore.settings.incrementDays ?? 5)),
    isPopular: Boolean(isPopular),
    sortOrder: Number(sortOrder || devStore.packages.length + 1),
    hasCustomRules: useCustom,
    customMinWithdrawUsd: useCustom ? Number(customMinWithdrawUsd ?? devStore.settings.minWithdrawUsd) : null,
    customMaxEarningPct: useCustom ? Number(customMaxEarningPct ?? devStore.settings.maxEarningPct) : null,
    allowCustomAmount: useCustomAmt,
    minAmountUsd: minAmt,
    maxAmountUsd: maxAmt,
    hasLimitedSlots: useSlots,
    maxSlots: slotsCap,
    slotUsedOffset:
      useSlots && manipulatedUsedSlots !== undefined && manipulatedUsedSlots !== null && manipulatedUsedSlots !== ''
        ? Math.max(0, Math.min(slotsCap, Math.floor(Number(manipulatedUsedSlots))))
        : 0,
    hasPeriodLimit: usePeriod,
    periodStart: usePeriod ? String(periodStart).trim() : null,
    periodEnd: usePeriod ? String(periodEnd).trim() : null,
  };
  devStore.packages.push(newPkg);
  await saveDevStore(devStore);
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
    allowCustomAmount,
    minAmountUsd,
    maxAmountUsd,
    hasLimitedSlots,
    maxSlots,
    manipulatedUsedSlots,
    hasPeriodLimit,
    periodStart,
    periodEnd,
  }
) {
  await syncFromMySql();
  const pkg = devStore.packages.find((p) => p.slug === slug);
  if (!pkg) return null;

  if (name !== undefined && String(name).trim()) pkg.name = String(name).trim();
  if (priceUsd !== undefined && Number.isFinite(Number(priceUsd)) && Number(priceUsd) > 0) {
    pkg.priceUsd = Number(priceUsd);
  }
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
  if (allowCustomAmount !== undefined) {
    pkg.allowCustomAmount = Boolean(allowCustomAmount);
    if (pkg.allowCustomAmount) {
      const minAmt = Number(minAmountUsd);
      const maxAmt = Number(maxAmountUsd);
      if (!Number.isFinite(minAmt) || minAmt <= 0 || !Number.isFinite(maxAmt) || maxAmt < minAmt) {
        throw new Error('Custom amount min and max must be valid positive numbers (max >= min).');
      }
      pkg.minAmountUsd = minAmt;
      pkg.maxAmountUsd = maxAmt;
    } else {
      pkg.minAmountUsd = null;
      pkg.maxAmountUsd = null;
    }
  }
  if (hasLimitedSlots !== undefined) {
    pkg.hasLimitedSlots = Boolean(hasLimitedSlots);
    if (pkg.hasLimitedSlots) {
      const slotsCap = Math.floor(Number(maxSlots));
      if (!Number.isFinite(slotsCap) || slotsCap < 1) {
        throw new Error('Limited slots must be at least 1.');
      }
      pkg.maxSlots = slotsCap;
      if (manipulatedUsedSlots !== undefined && manipulatedUsedSlots !== null && manipulatedUsedSlots !== '') {
        const desiredUsed = Math.max(0, Math.min(slotsCap, Math.floor(Number(manipulatedUsedSlots))));
        const actualUsed = getPackageSlotsUsed(pkg.slug);
        pkg.slotUsedOffset = desiredUsed - actualUsed;
      }
    } else {
      pkg.maxSlots = null;
      pkg.slotUsedOffset = 0;
    }
  }
  if (hasPeriodLimit !== undefined) {
    pkg.hasPeriodLimit = Boolean(hasPeriodLimit);
    if (pkg.hasPeriodLimit) {
      if (!periodStart || !periodEnd) {
        throw new Error('Start date and end date are required when Period Limit is enabled.');
      }
      if (new Date(periodEnd) < new Date(periodStart)) {
        throw new Error('Period end date must be on or after start date.');
      }
      pkg.periodStart = String(periodStart).trim();
      pkg.periodEnd = String(periodEnd).trim();
    } else {
      pkg.periodStart = null;
      pkg.periodEnd = null;
    }
  }

  await saveDevStore(devStore);
  return pkg;
}

async function deleteCatalogPackage(slug) {
  await syncFromMySql();
  const idx = devStore.packages.findIndex((p) => p.slug === slug);
  if (idx === -1) return false;
  devStore.packages.splice(idx, 1);
  await saveDevStore(devStore);
  return true;
}

async function getUserWithdrawals(username) {
  await syncFromMySql();
  syncPendingWithdrawalFees();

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

async function getUserNotifications(username) {
  await syncFromMySql();
  const uname = String(username || '').trim().toLowerCase();
  if (!uname) return { notifications: [], activities: [] };

  const pkgs = await getUserPackages(username);
  const wds = await getUserWithdrawals(username);
  const bonuses = (devStore.referralBonuses || []).filter(
    (b) => String(b.beneficiaryUsername || '').toLowerCase() === uname
  );
  const user = await userRepo.findByUsername(username);
  const payouts = await userRepo.getPayoutAccounts(username);

  const notifications = [];
  const activities = [];

  for (const p of pkgs) {
    if (p.status === 'pending_approval') {
      notifications.push({
        id: `pkg-pend-${p.uid}`,
        icon: 'clock',
        text: `${p.packageName} (${p.uid}) deposit is awaiting Admin approval.`,
        createdAt: p.createdAt,
        tab: 'packages',
      });
    } else if (p.status === 'active') {
      notifications.push({
        id: `pkg-act-${p.uid}`,
        icon: 'sparkles',
        text: `${p.packageName} (${p.uid}) is Active • Day ${p.daysElapsed || 1} (${Number(p.currentRate).toFixed(2)}%/day).`,
        createdAt: p.lastAccrualAt || p.activatedAt || p.createdAt,
        tab: 'packages',
      });
    } else if (p.status === 'completed') {
      notifications.push({
        id: `pkg-comp-${p.uid}`,
        icon: 'check',
        text: `${p.packageName} (${p.uid}) reached 300% cap ($${Number(p.maxEarningUsd).toFixed(2)}).`,
        createdAt: p.completedAt || p.createdAt,
        tab: 'packages',
      });
    } else if (p.status === 'rejected') {
      notifications.push({
        id: `pkg-rej-${p.uid}`,
        icon: 'alert',
        text: `${p.packageName} (${p.uid}) deposit rejected${p.rejectionReason ? `: ${p.rejectionReason}` : '.'}`,
        createdAt: p.rejectedAt || p.createdAt,
        tab: 'transactions',
      });
    }
    activities.push({
      id: `act-pkg-${p.uid}`,
      text: `Submitted ${p.packageName} ($${Number(p.amountUsd).toLocaleString()}) activation.`,
      createdAt: p.createdAt,
    });
  }

  for (const w of wds) {
    const st = w.status || 'completed';
    if (st === 'pending_approval') {
      notifications.push({
        id: `wd-pend-${w.id}`,
        icon: 'wallet',
        text: `Withdrawal ${w.id} ($${Number(w.amountUsd).toFixed(2)} via ${w.payoutMethod}) is awaiting Admin approval.`,
        createdAt: w.createdAt,
        tab: 'withdrawals',
      });
    } else if (st === 'completed' || st === 'paid') {
      notifications.push({
        id: `wd-done-${w.id}`,
        icon: 'check',
        text: `Withdrawal ${w.id} ($${Number(w.amountUsd).toFixed(2)} via ${w.payoutMethod}) approved & paid!`,
        createdAt: w.approvedAt || w.createdAt,
        tab: 'withdrawals',
      });
    } else if (st === 'rejected') {
      notifications.push({
        id: `wd-rej-${w.id}`,
        icon: 'alert',
        text: `Withdrawal ${w.id} ($${Number(w.amountUsd).toFixed(2)}) was rejected and refunded.`,
        createdAt: w.rejectedAt || w.createdAt,
        tab: 'withdrawals',
      });
    }
    activities.push({
      id: `act-wd-${w.id}`,
      text: `Requested $${Number(w.amountUsd).toFixed(2)} payout via ${w.payoutMethod}.`,
      createdAt: w.createdAt,
    });
  }

  for (const b of bonuses) {
    notifications.push({
      id: `ref-${b.id}`,
      icon: 'user_plus',
      text: `Earned +$${Number(b.bonusUsd).toFixed(2)} (L${b.level} ${b.bonusPct}%) from @${b.sourceUsername}.`,
      createdAt: b.createdAt,
      tab: 'referrals',
    });
  }

  if (user) {
    activities.push({
      id: `act-acct-${user.id}`,
      text: `Account @${user.username} verified on VaultX PH.`,
      createdAt: user.created_at || new Date().toISOString(),
    });
    if (user.two_factor_enabled) {
      activities.push({
        id: `act-2fa-${user.id}`,
        text: 'Google Authenticator 2FA protection enabled.',
        createdAt: user.updated_at || user.created_at || new Date().toISOString(),
      });
    }
  }

  if (payouts.usdtWallet || payouts.gcashNumber || payouts.gotymeAccount) {
    activities.push({
      id: 'act-payout-cfg',
      text: `Receiving channels configured (${[
        payouts.usdtWallet ? 'USDT TRC20' : null,
        payouts.gcashNumber ? 'GCash' : null,
        payouts.gotymeAccount ? 'GoTyme' : null,
      ]
        .filter(Boolean)
        .join(' & ')}).`,
      createdAt: new Date().toISOString(),
    });
  } else {
    notifications.push({
      id: 'notif-setup-payout',
      icon: 'wallet',
      text: 'Configure your USDT (TRC20) or GCash receiving account in Settings to enable withdrawals.',
      createdAt: user?.created_at || new Date().toISOString(),
      tab: 'security',
    });
  }

  notifications.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  activities.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    notifications: notifications.slice(0, 12),
    activities: activities.slice(0, 8),
  };
}

async function withdrawReferralEarnings(username, opts = {}) {
  const key = String(username || '').trim().toLowerCase();
  if (inFlightReferralWithdrawals.has(key)) {
    return { ok: false, message: 'A referral withdrawal request is already in progress.' };
  }
  const runPromise = withdrawReferralEarningsImpl(username, opts).finally(() => {
    inFlightReferralWithdrawals.delete(key);
  });
  inFlightReferralWithdrawals.set(key, runPromise);
  return runPromise;
}

async function withdrawReferralEarningsImpl(
  username,
  { payoutMethod = 'USDT TRC20', otp = '', rateLockId = '' } = {}
) {
  await syncFromMySql();
  if (devStore.settings?.withdrawalsEnabled === false) {
    return { ok: false, message: 'Withdrawals are currently disabled by the administrator.' };
  }
  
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
  // Consume OTP immediately to prevent concurrent replay
  await userRepo.updateOtp(otpCheck.user.email, null, null);

  const payout = await resolveConfiguredPayout(username, payoutMethod);
  if (!payout.ok) return payout;

  const net = await getReferralNetwork(username);
  const minWithdraw = Number(devStore.settings.minReferralWithdrawUsd ?? devStore.settings.minWithdrawUsd ?? 5);
  if (net.withdrawableReferralUsd < minWithdraw) {
    return {
      ok: false,
      message: `Minimum withdrawal is $${minWithdraw.toFixed(2)}. Available referral earnings: $${net.withdrawableReferralUsd.toFixed(2)}.`,
    };
  }

  const rateInfo = await resolveWithdrawalPhpRate(rateLockId);
  if (!rateInfo.ok) return rateInfo;

  if (!Array.isArray(devStore.withdrawals)) {
    devStore.withdrawals = [];
  }

  const phpRate = rateInfo.phpRate;
  const fees = computeWithdrawalFees(net.withdrawableReferralUsd, phpRate);

  const entry = {
    id: `WD-REF-${Date.now().toString().slice(-6)}`,
    type: 'referral',
    username,
    packageUid: 'REF-BONUS',
    packageName: 'Referral Network',
    amountUsd: net.withdrawableReferralUsd,
    payoutMethod: payout.method,
    payoutAccount: payout.account,
    feePct: fees.feePct,
    feeUsd: fees.feeUsd,
    feePhp: fees.feePhp,
    totalFeePhp: fees.totalFeePhp,
    grossPhp: fees.grossPhp,
    netPhp: fees.netPhp,
    netUsd: fees.netUsd,
    phpRate,
    rateSource: rateInfo.rateSource,
    rateLockedAt: rateInfo.rateLockedAt,
    status: 'pending_approval',
    previousRate: 0,
    resetRate: 0,
    createdAt: new Date().toISOString(),
  };

  devStore.withdrawals.unshift(entry);
  await saveDevStore(devStore);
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

  const myKeys = [
    String(me.referral_code || '').toUpperCase(),
    String(me.username || '').toUpperCase(),
  ].filter(Boolean);
  const childrenByCode = new Map();
  for (const u of allUsers) {
    if (!u.referred_by) continue;
    const parentCode = String(u.referred_by).toUpperCase();
    if (!childrenByCode.has(parentCode)) childrenByCode.set(parentCode, []);
    childrenByCode.get(parentCode).push(u);
  }

  // BFS up to 4 levels (deduped by username)
  const levelUsers = { 1: [], 2: [], 3: [], 4: [] };
  const visited = new Set([me.username.toLowerCase()]);
  let frontier = myKeys;
  for (let lvl = 1; lvl <= 4; lvl++) {
    const nextFrontier = [];
    for (const code of frontier) {
      const kids = childrenByCode.get(code) || [];
      for (const kid of kids) {
        const kLower = kid.username.toLowerCase();
        if (visited.has(kLower)) continue;
        visited.add(kLower);
        levelUsers[lvl].push(kid);
        if (kid.referral_code) nextFrontier.push(String(kid.referral_code).toUpperCase());
        if (kid.username) nextFrontier.push(String(kid.username).toUpperCase());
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
  const linkClicks = devStore.referralClicks
    ? myKeys.reduce((sum, k) => sum + Number(devStore.referralClicks[k] || 0), 0)
    : 0;
  const conversionRate =
    linkClicks > 0 ? Number(((directInvites / linkClicks) * 100).toFixed(1)) : 0;

  const myBonuses =
    true ? devStore.referralBonuses.filter(
          (b) =>
            b.beneficiaryUsername &&
            b.beneficiaryUsername.toLowerCase() === me.username.toLowerCase()
        )
      : [];

  const approvedLeadershipUsd = Number(
    (Array.isArray(devStore.leadershipBonuses) ? devStore.leadershipBonuses : [])
      .filter(
        (b) =>
          b.status === 'approved' &&
          String(b.username || '').toLowerCase() === me.username.toLowerCase()
      )
      .reduce((sum, b) => sum + Number(b.bonusUsd || 0), 0)
      .toFixed(2)
  );

  const referralBonusOnlyUsd = Number(
    myBonuses.reduce((sum, b) => sum + Number(b.bonusUsd || 0), 0).toFixed(2)
  );
  const totalBonusUsd = Number((referralBonusOnlyUsd + approvedLeadershipUsd).toFixed(2));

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
  { id: 'vip_bronze', name: 'VIP Bronze', gsvTarget: 10000, prevTarget: 0, bonusPct: 2, fullBonusUsd: 200 },
  { id: 'vip_silver', name: 'VIP Silver', gsvTarget: 30000, prevTarget: 10000, bonusPct: 3, fullBonusUsd: 600 },
  { id: 'vip_gold', name: 'VIP Gold', gsvTarget: 50000, prevTarget: 30000, bonusPct: 4, fullBonusUsd: 800 },
  { id: 'vip_diamond', name: 'VIP Diamond', gsvTarget: 100000, prevTarget: 50000, bonusPct: 5, fullBonusUsd: 2500 },
];

function ensureLeadershipStore() {
  if (!Array.isArray(devStore.leadershipBonuses)) {
    devStore.leadershipBonuses = [];
  }
  if (!devStore.leadershipConfig || typeof devStore.leadershipConfig !== 'object') {
    devStore.leadershipConfig = { uplineSplitPct: 50, downlineSplitPct: 50 };
  }
  return {
    bonuses: devStore.leadershipBonuses,
    config: devStore.leadershipConfig,
  };
}

function collectFullDownlineUsernames(rootUser, allUsers) {
  const downline = new Set();
  if (!rootUser) return downline;
  const childrenByCode = new Map();
  for (const u of allUsers) {
    if (!u.referred_by) continue;
    const pCode = String(u.referred_by).toUpperCase();
    if (!childrenByCode.has(pCode)) childrenByCode.set(pCode, []);
    childrenByCode.get(pCode).push(u);
  }
  const visited = new Set([String(rootUser.username || '').toLowerCase()]);
  let frontier = [
    String(rootUser.referral_code || '').toUpperCase(),
    String(rootUser.username || '').toUpperCase(),
  ].filter(Boolean);
  while (frontier.length > 0) {
    const next = [];
    for (const code of frontier) {
      for (const kid of childrenByCode.get(code) || []) {
        const kLower = String(kid.username || '').toLowerCase();
        if (!kLower || visited.has(kLower)) continue;
        visited.add(kLower);
        downline.add(kLower);
        if (kid.referral_code) next.push(String(kid.referral_code).toUpperCase());
        if (kid.username) next.push(String(kid.username).toUpperCase());
      }
    }
    frontier = next;
  }
  return downline;
}

function collectUplineUsernames(user, allUsers) {
  const uplines = new Set();
  if (!user) return uplines;
  const byCode = new Map();
  for (const u of allUsers) {
    if (u.referral_code) byCode.set(String(u.referral_code).toUpperCase(), u);
    if (u.username) byCode.set(String(u.username).toUpperCase(), u);
  }
  let cursor = user;
  const seen = new Set([String(user.username || '').toLowerCase()]);
  for (let i = 0; i < 50; i++) {
    if (!cursor || !cursor.referred_by) break;
    const up = byCode.get(String(cursor.referred_by).toUpperCase());
    if (!up) break;
    const uLower = String(up.username || '').toLowerCase();
    if (seen.has(uLower)) break;
    seen.add(uLower);
    uplines.add(uLower);
    cursor = up;
  }
  return uplines;
}

async function evaluateLeadershipBonuses() {
  const { bonuses, config } = ensureLeadershipStore();
  const allUsers = await userRepo.getAllUsers();
  const uplinePct = Number(config.uplineSplitPct ?? 50);
  const downlinePct = Number(config.downlineSplitPct ?? 50);

  const gsvByUsername = new Map();
  const downlineMap = new Map();
  for (const u of allUsers) {
    const dl = collectFullDownlineUsernames(u, allUsers);
    downlineMap.set(u.username.toLowerCase(), dl);
    const gsv = Number(
      devStore.userPackages
        .filter(
          (p) =>
            dl.has(String(p.username || '').toLowerCase()) &&
            (p.status === 'active' || p.status === 'completed')
        )
        .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0)
        .toFixed(2)
    );
    gsvByUsername.set(u.username.toLowerCase(), gsv);
  }

  const created = [];
  for (const u of allUsers) {
    const uLower = u.username.toLowerCase();
    const gsv = gsvByUsername.get(uLower) || 0;
    const dl = downlineMap.get(uLower) || new Set();
    const ul = collectUplineUsernames(u, allUsers);

    for (const rank of LEADERSHIP_RANKS) {
      if (gsv < rank.gsvTarget) continue;
      const alreadyHas = bonuses.some(
        (b) =>
          b.status !== 'rejected' &&
          b.rankId === rank.id &&
          String(b.username || '').toLowerCase() === uLower
      );
      if (alreadyHas) continue;

      const downlineHasRank = bonuses.some(
        (b) =>
          b.status !== 'rejected' &&
          b.rankId === rank.id &&
          dl.has(String(b.username || '').toLowerCase())
      );
      const uplineHasRank = bonuses.some(
        (b) =>
          b.status !== 'rejected' &&
          b.rankId === rank.id &&
          ul.has(String(b.username || '').toLowerCase())
      );

      let splitRole = 'full';
      let splitPct = 100;
      if (downlineHasRank) {
        splitRole = 'upline_split';
        splitPct = uplinePct;
      } else if (uplineHasRank) {
        splitRole = 'downline_split';
        splitPct = downlinePct;
      }

      const bonusUsd = Number((rank.fullBonusUsd * (splitPct / 100)).toFixed(2));
      const entry = {
        id: `LB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        username: u.username,
        rankId: rank.id,
        rankName: rank.name,
        gsvAtAchievement: gsv,
        incrementalVolumeUsd: rank.gsvTarget - rank.prevTarget,
        bonusPct: rank.bonusPct,
        fullBonusUsd: rank.fullBonusUsd,
        splitRole,
        splitPct,
        bonusUsd,
        status: 'pending_approval',
        createdAt: new Date().toISOString(),
        approvedAt: null,
        approvedBy: '',
        rejectionReason: '',
      };
      bonuses.unshift(entry);
      created.push(entry);
    }
  }
  return created;
}

async function getLeadershipJourney(username) {
  await syncFromMySql();
  const { bonuses, config } = ensureLeadershipStore();
  const network = await getReferralNetwork(username);
  const allUsers = await userRepo.getAllUsers();
  const me = allUsers.find(
    (u) => u.username.toLowerCase() === String(username || '').toLowerCase()
  );

  // Full downline tree GSV (all levels below referrer)
  let gsvUsd = 0;
  if (me) {
    const downlineUsernames = collectFullDownlineUsernames(me, allUsers);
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

  const myClaims = bonuses
    .filter((b) => String(b.username || '').toLowerCase() === String(username || '').toLowerCase())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const approvedLeadershipUsd = Number(
    myClaims
      .filter((c) => c.status === 'approved')
      .reduce((s, c) => s + Number(c.bonusUsd || 0), 0)
      .toFixed(2)
  );
  const pendingLeadershipUsd = Number(
    myClaims
      .filter((c) => c.status === 'pending_approval')
      .reduce((s, c) => s + Number(c.bonusUsd || 0), 0)
      .toFixed(2)
  );

  const timeline = [];
  if (achievedRank) {
    timeline.push({
      date: 'Current',
      title: `${achievedRank.name} (${achievedRank.bonusPct}%) — Achieved`,
      active: true,
    });
  }
  if (gsvUsd > 0) {
    timeline.push({
      date: 'Live',
      title: `Full Downline Group Sales reached $${gsvUsd.toLocaleString()}`,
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
    currentRankName: achievedRank ? achievedRank.name : 'VIP Bronze (In Progress)',
    achievedRankId: achievedRank ? achievedRank.id : null,
    nextRank,
    progressPct,
    remainingGsv,
    projectedMonthlyUsd: approvedLeadershipUsd,
    lifetimeLeadershipUsd: approvedLeadershipUsd,
    approvedLeadershipUsd,
    pendingLeadershipUsd,
    claims: myClaims,
    splitConfig: config,
    ranks: LEADERSHIP_RANKS,
    timeline,
  };
}

async function getAdminLeadershipOverview(statusFilter = 'all') {
  await syncFromMySql();
  const { bonuses, config } = ensureLeadershipStore();
  const sorted = [...bonuses].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const items =
    !statusFilter || statusFilter === 'all'
      ? sorted
      : sorted.filter((b) => b.status === statusFilter);
  const summary = {
    pendingCount: sorted.filter((b) => b.status === 'pending_approval').length,
    approvedCount: sorted.filter((b) => b.status === 'approved').length,
    rejectedCount: sorted.filter((b) => b.status === 'rejected').length,
    totalCount: sorted.length,
    pendingUsd: Number(
      sorted
        .filter((b) => b.status === 'pending_approval')
        .reduce((s, b) => s + Number(b.bonusUsd || 0), 0)
        .toFixed(2)
    ),
    approvedUsd: Number(
      sorted
        .filter((b) => b.status === 'approved')
        .reduce((s, b) => s + Number(b.bonusUsd || 0), 0)
        .toFixed(2)
    ),
  };
  return { config, ranks: LEADERSHIP_RANKS, items, summary };
}

async function updateLeadershipConfig({ uplineSplitPct, downlineSplitPct } = {}) {
  await syncFromMySql();
  const up = Number(uplineSplitPct);
  const dn = Number(downlineSplitPct);
  if (!Number.isFinite(up) || !Number.isFinite(dn) || up < 0 || dn < 0 || Math.round(up + dn) !== 100) {
    return { ok: false, message: 'Upline % and Downline % must be non-negative numbers totaling 100%.' };
  }
  devStore.leadershipConfig = {
    uplineSplitPct: Number(up.toFixed(2)),
    downlineSplitPct: Number(dn.toFixed(2)),
  };
  await saveDevStore(devStore);
  return { ok: true, config: devStore.leadershipConfig };
}

async function approveLeadershipBonus(id, { approvedBy = 'admin' } = {}) {
  await syncFromMySql();
  const { bonuses } = ensureLeadershipStore();
  const item = bonuses.find((b) => b.id === id);
  if (!item || item.status !== 'pending_approval') {
    return { ok: false, message: 'Pending leadership bonus not found.' };
  }
  item.status = 'approved';
  item.approvedBy = String(approvedBy || 'admin').trim();
  item.approvedAt = new Date().toISOString();
  await saveDevStore(devStore);
  return { ok: true, item };
}

async function rejectLeadershipBonus(id, { rejectedBy = 'admin', reason = '' } = {}) {
  await syncFromMySql();
  const { bonuses } = ensureLeadershipStore();
  const item = bonuses.find((b) => b.id === id);
  if (!item || item.status !== 'pending_approval') {
    return { ok: false, message: 'Pending leadership bonus not found.' };
  }
  item.status = 'rejected';
  item.rejectedBy = String(rejectedBy || 'admin').trim();
  item.rejectedAt = new Date().toISOString();
  item.rejectionReason = String(reason || 'Rejected by Admin.').trim();
  await saveDevStore(devStore);
  return { ok: true, item };
}

async function reEvaluateLeadershipBonuses() {
  await syncFromMySql();
  const created = await evaluateLeadershipBonuses();
  if (created.length > 0) {
    await saveDevStore(devStore);
  }
  return created;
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
    const unameKey = String(user.username || '').toUpperCase();
    const seenKids = new Set();
    const combinedKids = [
      ...(childrenByCode.get(code) || []),
      ...(unameKey !== code ? childrenByCode.get(unameKey) || [] : []),
    ].filter((k) => {
      const kl = k.username.toLowerCase();
      if (seenKids.has(kl)) return false;
      seenKids.add(kl);
      return true;
    });
    const rawKids = level < 4 ? combinedKids : [];
    return {
      username: user.username,
      level,
      isActivated: activePackageUsers.has(user.username.toLowerCase()),
      children: rawKids.map((k) => buildNode(k, level + 1)),
    };
  }

  return buildNode(me, 0);
}

async function addAdminProfitDeposit({
  amountUsd,
  note = '',
  adminUsername = 'admin',
  jdpayOutTradeNo = null,
  chargePhp = null,
} = {}) {
  await syncFromMySql();
  const amt = Number(amountUsd);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, message: 'Deposit profit amount must be greater than 0.' };
  }
  if (!Array.isArray(devStore.adminProfitDeposits)) {
    devStore.adminProfitDeposits = [];
  }
  const cleanTradeNo = jdpayOutTradeNo ? String(jdpayOutTradeNo).trim() : '';
  if (cleanTradeNo) {
    const existing = devStore.adminProfitDeposits.find(
      (d) =>
        String(d.jdpayOutTradeNo || '') === cleanTradeNo ||
        String(d.note || '').includes(cleanTradeNo)
    );
    if (existing) {
      return { ok: true, alreadyCredited: true, item: existing, overview: await getEcosystemOverview() };
    }
  }
  const entry = {
    id: `PRF-${Date.now().toString().slice(-6)}`,
    amountUsd: Number(amt.toFixed(2)),
    note: String(note || 'Generated investment profit deposit').trim(),
    adminUsername: String(adminUsername || 'admin'),
    ...(cleanTradeNo ? { jdpayOutTradeNo: cleanTradeNo } : {}),
    ...(Number.isFinite(Number(chargePhp)) && Number(chargePhp) > 0
      ? { chargePhp: Number(Number(chargePhp).toFixed(2)) }
      : {}),
    createdAt: new Date().toISOString(),
  };
  devStore.adminProfitDeposits.unshift(entry);
  await saveDevStore(devStore);
  return { ok: true, item: entry, overview: await getEcosystemOverview() };
}

async function createPendingTreasuryJdpayOrder({
  outTradeNo,
  amountUsd,
  note = 'Treasury JDPay Deposit',
  chargePhp,
  phpRate = 58,
  adminUsername = 'admin',
} = {}) {
  await syncFromMySql();
  if (!Array.isArray(devStore.pendingTreasuryJdpayOrders)) {
    devStore.pendingTreasuryJdpayOrders = [];
  }
  const cleanTradeNo = String(outTradeNo || '').trim();
  const existing = devStore.pendingTreasuryJdpayOrders.find((o) => o.outTradeNo === cleanTradeNo);
  if (existing) return existing;
  const order = {
    outTradeNo: cleanTradeNo,
    amountUsd: Number(Number(amountUsd || 0).toFixed(2)),
    note: String(note || 'Treasury JDPay Deposit').trim(),
    chargePhp: Number(Number(chargePhp || 0).toFixed(2)),
    phpRate: Number(phpRate || 58),
    adminUsername: String(adminUsername || 'admin'),
    status: 'pending',
    credited: false,
    createdAt: new Date().toISOString(),
  };
  devStore.pendingTreasuryJdpayOrders.unshift(order);
  if (devStore.pendingTreasuryJdpayOrders.length > 200) {
    devStore.pendingTreasuryJdpayOrders = devStore.pendingTreasuryJdpayOrders.slice(0, 200);
  }
  await saveDevStore(devStore);
  return order;
}

async function verifyAndCreditTreasuryJdpayOrder({
  outTradeNo,
  adminUsername = 'admin',
  callbackPayload = null,
  skipOverview = false,
} = {}) {
  await syncFromMySql();
  const cleanTradeNo = String(outTradeNo || '').trim();
  if (!cleanTradeNo) {
    return { ok: false, verified: false, reason: 'missing_out_trade_no', message: 'Missing order ID.' };
  }
  if (!Array.isArray(devStore.pendingTreasuryJdpayOrders)) {
    devStore.pendingTreasuryJdpayOrders = [];
  }
  if (!Array.isArray(devStore.adminProfitDeposits)) {
    devStore.adminProfitDeposits = [];
  }

  const entry = devStore.pendingTreasuryJdpayOrders.find((o) => o.outTradeNo === cleanTradeNo);
  const alreadyDeposited = devStore.adminProfitDeposits.find(
    (d) =>
      String(d.jdpayOutTradeNo || '') === cleanTradeNo ||
      String(d.note || '').includes(cleanTradeNo)
  );
  if (alreadyDeposited) {
    if (entry && !entry.credited) {
      entry.credited = true;
      entry.status = 'paid';
      entry.creditedAt = alreadyDeposited.createdAt || new Date().toISOString();
      await saveDevStore(devStore);
    }
    return {
      ok: true,
      verified: true,
      alreadyCredited: true,
      item: alreadyDeposited,
      ...(skipOverview ? {} : { overview: await getEcosystemOverview() }),
    };
  }

  const gateway = new JdpayGateway();
  const resp = await gateway.queryOrder({ order_id: cleanTradeNo });
  if (!resp || resp.status === undefined) {
    return {
      ok: false,
      verified: false,
      reason: 'gateway_query_failed',
      status: entry?.status || 'pending',
      message: resp?.message || 'Unable to verify payment status with JDPay.',
    };
  }

  const jdStatus = String(resp.status);
  if (jdStatus === '3') {
    if (entry) {
      entry.status = 'cancelled';
      await saveDevStore(devStore);
    }
    return {
      ok: false,
      verified: false,
      reason: 'cancelled',
      status: 'cancelled',
      message: 'JDPay order failed or was cancelled.',
    };
  }

  if (jdStatus !== '5') {
    return {
      ok: false,
      verified: false,
      reason: 'not_paid_yet',
      status: jdStatus || 'pending',
      message: 'Payment is not yet confirmed as paid by JDPay.',
    };
  }

  const paidPhp = Number(resp.amount || callbackPayload?.amount || entry?.chargePhp || 0);
  const phpRate = Number(entry?.phpRate || devStore.settings?.phpRate || 58);
  let amountUsd = Number(entry?.amountUsd || 0);
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    if (!Number.isFinite(paidPhp) || paidPhp <= 0) {
      return {
        ok: false,
        verified: false,
        reason: 'amount_missing',
        message: 'JDPay confirmed payment but returned no amount.',
      };
    }
    amountUsd = Number((paidPhp / 1.02 / phpRate).toFixed(2));
  }

  const baseNote = entry?.note || 'Recovered Treasury JDPay Deposit';
  const actor = entry?.adminUsername || adminUsername || 'admin';
  const profitEntry = {
    id: `PRF-${Date.now().toString().slice(-6)}`,
    amountUsd: Number(amountUsd.toFixed(2)),
    note: `${baseNote} [JDPay ${cleanTradeNo}]`,
    adminUsername: String(actor),
    jdpayOutTradeNo: cleanTradeNo,
    chargePhp: Number((paidPhp || entry?.chargePhp || 0).toFixed(2)),
    createdAt: new Date().toISOString(),
  };

  devStore.adminProfitDeposits.unshift(profitEntry);
  if (entry) {
    entry.credited = true;
    entry.status = 'paid';
    entry.creditedAt = profitEntry.createdAt;
  } else {
    devStore.pendingTreasuryJdpayOrders.unshift({
      outTradeNo: cleanTradeNo,
      amountUsd: profitEntry.amountUsd,
      note: baseNote,
      chargePhp: profitEntry.chargePhp,
      phpRate,
      adminUsername: profitEntry.adminUsername,
      status: 'paid',
      credited: true,
      creditedAt: profitEntry.createdAt,
      createdAt: profitEntry.createdAt,
    });
  }
  await saveDevStore(devStore);

  return {
    ok: true,
    verified: true,
    alreadyCredited: false,
    item: profitEntry,
    ...(skipOverview ? {} : { overview: await getEcosystemOverview() }),
  };
}

let lastTreasuryReconcileAt = 0;
async function reconcilePendingTreasuryJdpayOrders({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastTreasuryReconcileAt < 10000) return;
  const pending = (devStore.pendingTreasuryJdpayOrders || []).filter(
    (o) => !o.credited && o.status !== 'cancelled'
  );
  if (pending.length === 0) return;
  lastTreasuryReconcileAt = now;
  const cutoff = now - 72 * 60 * 60 * 1000;
  for (const order of pending.slice(0, 10)) {
    const createdMs = new Date(order.createdAt || 0).getTime();
    if (createdMs && createdMs < cutoff) continue;
    try {
      await verifyAndCreditTreasuryJdpayOrder({
        outTradeNo: order.outTradeNo,
        adminUsername: order.adminUsername || 'admin',
        skipOverview: true,
      });
    } catch (err) {
      console.warn('[Treasury JDPay Reconcile]', order.outTradeNo, err.message);
    }
  }
}

async function getEcosystemOverview() {
  await syncFromMySql();
  await reconcilePendingTreasuryJdpayOrders();
  const allUsers = await userRepo.getAllUsers();
  const userPkgs = devStore.userPackages || [];
  const bonuses = devStore.referralBonuses || [];
  const wds = devStore.withdrawals || [];
  const profitDeposits = Array.isArray(devStore.adminProfitDeposits) ? devStore.adminProfitDeposits : [];

  const totalMembers = allUsers.length;
  const activeMembersCount = allUsers.filter((u) => u.status === 'active').length;
  const approvedPackages = userPkgs.filter((p) => p.status === 'active' || p.status === 'completed');
  const activeOnlyPackages = userPkgs.filter((p) => p.status === 'active');
  const completedPackages = userPkgs.filter((p) => p.status === 'completed');
  const pendingDeposits = userPkgs.filter((p) => p.status === 'pending_approval');

  // Top Treasury Figures
  const totalGrossUsd = Number(
    approvedPackages.reduce((s, p) => s + Number(p.amountUsd || 0), 0).toFixed(2)
  );
  // Full 19% One-Time Referral Bonus allocation per activation: 10% (L1) + 5% (L2) + 3% (L3) + 1% (L4)
  const totalReferralAllocationUsd = Number((totalGrossUsd * 0.19).toFixed(2));
  const totalReferralsDistributedUsd = Number(
    bonuses.reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)
  );
  const totalReferralsUsd = totalReferralAllocationUsd;
  const totalNetUsd = Number((totalGrossUsd - totalReferralsUsd).toFixed(2));
  const totalMemberInterestUsd = Number(
    approvedPackages.reduce((s, p) => s + Number(p.totalEarnedUsd || 0), 0).toFixed(2)
  );
  // Only count profits on active/completed packages that are NOT yet paid or withdrawn by users
  const unpaidActiveProfitsUsd = Number(
    approvedPackages.reduce((s, p) => s + Number(p.availableProfitUsd || 0), 0).toFixed(2)
  );
  const totalAdminProfitDepositedUsd = Number(
    profitDeposits.reduce((s, d) => s + Number(d.amountUsd || 0), 0).toFixed(2)
  );
  // Net position vs unpaid/unwithdrawn active package profits (can be negative if deficit, or positive with new deposits/admin profit)
  const netPayablesPositionUsd = Number(
    (totalNetUsd + totalAdminProfitDepositedUsd - unpaidActiveProfitsUsd).toFixed(2)
  );

  const outstandingWithdrawableUsd = unpaidActiveProfitsUsd;
  const pendingDepositsUsd = Number(
    pendingDeposits.reduce((s, p) => s + Number(p.amountUsd || 0), 0).toFixed(2)
  );
  const pendingWithdrawals = wds.filter((w) => (w.status || 'completed') === 'pending_approval');
  const paidWithdrawals = wds.filter((w) => {
    const st = w.status || 'completed';
    return st === 'completed' || st === 'paid';
  });
  const pendingWithdrawalsUsd = Number(
    pendingWithdrawals.reduce((s, w) => s + Number(w.amountUsd || 0), 0).toFixed(2)
  );
  const paidWithdrawalsUsd = Number(
    paidWithdrawals.reduce((s, w) => s + Number(w.amountUsd || 0), 0).toFixed(2)
  );
  const totalVolumeUsd = totalGrossUsd;
  const totalRewardsUsd = Number((totalMemberInterestUsd + totalReferralsUsd).toFixed(2));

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
      activeMembersCount,
      activePackagesCount: activeOnlyPackages.length,
      completedPackagesCount: completedPackages.length,
      pendingDepositsCount: pendingDeposits.length,
      pendingDepositsUsd,
      pendingWithdrawalsCount: pendingWithdrawals.length,
      pendingWithdrawalsUsd,
      paidWithdrawalsUsd,
      totalVolumeUsd,
      totalRewardsUsd,
      totalGrossUsd,
      totalReferralsUsd,
      totalReferralAllocationUsd,
      totalReferralsDistributedUsd,
      totalNetUsd,
      totalMemberInterestUsd,
      unpaidActiveProfitsUsd,
      totalAdminProfitDepositedUsd,
      netPayablesPositionUsd,
      outstandingWithdrawableUsd,
    },
    adminProfitDeposits: profitDeposits.slice(0, 20),
    pendingTreasuryJdpayOrders: (devStore.pendingTreasuryJdpayOrders || [])
      .filter((o) => !o.credited && o.status !== 'cancelled')
      .slice(0, 10),
    topEarners,
    topRanks,
    recentRegistrations,
  };
}

async function getReceivingMethods() {
  await syncFromMySql();
  if (!devStore.receivingMethods) {
    devStore.receivingMethods = { gotyme: [], gcash: [], crypto: [] };
  }
  return {
    gotyme: Array.isArray(devStore.receivingMethods.gotyme) ? devStore.receivingMethods.gotyme : [],
    gcash: Array.isArray(devStore.receivingMethods.gcash) ? devStore.receivingMethods.gcash : [],
    crypto: Array.isArray(devStore.receivingMethods.crypto) ? devStore.receivingMethods.crypto : [],
  };
}

async function addReceivingMethod({
  channel,
  accountName,
  accountId,
  qrImage,
  cryptoType,
  network,
  walletAddress,
}) {
  await syncFromMySql();
  const ch = String(channel || '').toLowerCase();
  if (!['gotyme', 'gcash', 'crypto'].includes(ch)) {
    return { ok: false, message: 'Invalid receiving method channel.' };
  }
  if (!devStore.receivingMethods) {
    devStore.receivingMethods = { gotyme: [], gcash: [], crypto: [] };
  }
  if (!Array.isArray(devStore.receivingMethods[ch])) {
    devStore.receivingMethods[ch] = [];
  }
  if (devStore.receivingMethods[ch].length >= 5) {
    return { ok: false, message: `Maximum of 5 ${ch.toUpperCase()} receiving accounts reached.` };
  }

  let entry;
  if (ch === 'crypto') {
    if (!String(cryptoType || '').trim() || !String(network || '').trim() || !String(walletAddress || '').trim()) {
      return { ok: false, message: 'Crypto type, network, and wallet address are required.' };
    }
    entry = {
      id: `RM-CRY-${Date.now().toString().slice(-6)}`,
      channel: 'crypto',
      cryptoType: String(cryptoType).trim().toUpperCase(),
      network: String(network).trim().toUpperCase(),
      walletAddress: String(walletAddress).trim(),
      createdAt: new Date().toISOString(),
    };
  } else {
    if (!String(accountName || '').trim() || !String(accountId || '').trim() || !qrImage) {
      return { ok: false, message: 'Account name, account ID, and QR picture are required.' };
    }
    entry = {
      id: `RM-${ch.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`,
      channel: ch,
      accountName: String(accountName).trim(),
      accountId: String(accountId).trim(),
      qrImage,
      createdAt: new Date().toISOString(),
    };
  }

  devStore.receivingMethods[ch].push(entry);
  await saveDevStore(devStore);
  return { ok: true, item: entry, methods: await getReceivingMethods() };
}

async function deleteReceivingMethod(channel, id) {
  await syncFromMySql();
  const ch = String(channel || '').toLowerCase();
  if (!devStore.receivingMethods || !Array.isArray(devStore.receivingMethods[ch])) {
    return { ok: false, message: 'Receiving method not found.' };
  }
  const before = devStore.receivingMethods[ch].length;
  devStore.receivingMethods[ch] = devStore.receivingMethods[ch].filter((x) => x.id !== id);
  if (devStore.receivingMethods[ch].length === before) {
    return { ok: false, message: 'Account not found.' };
  }
  await saveDevStore(devStore);
  return { ok: true, methods: await getReceivingMethods() };
}

async function getAdminReferralAudit() {
  await syncFromMySql();
  const bonuses = [...(devStore.referralBonuses || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const wds = (devStore.withdrawals || []).filter((w) => w.type === 'referral' && w.status !== 'rejected');

  const levelTotals = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const byBeneficiary = new Map();

  for (const b of bonuses) {
    const lvl = Number(b.level || 1);
    const amt = Number(b.bonusUsd || 0);
    if (levelTotals[lvl] !== undefined) {
      levelTotals[lvl] = Number((levelTotals[lvl] + amt).toFixed(2));
    }
    const key = String(b.beneficiaryUsername || '').toLowerCase();
    if (!byBeneficiary.has(key)) {
      byBeneficiary.set(key, { username: b.beneficiaryUsername, bonusCount: 0, totalEarnedUsd: 0 });
    }
    const rec = byBeneficiary.get(key);
    rec.bonusCount += 1;
    rec.totalEarnedUsd = Number((rec.totalEarnedUsd + amt).toFixed(2));
  }

  const totalDistributedUsd = Number(
    bonuses.reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)
  );
  const totalReferralWithdrawnUsd = Number(
    wds.reduce((s, w) => s + Number(w.amountUsd || 0), 0).toFixed(2)
  );
  const topReferrers = [...byBeneficiary.values()]
    .sort((a, b) => b.totalEarnedUsd - a.totalEarnedUsd)
    .slice(0, 10);

  return {
    summary: {
      totalDistributedUsd,
      totalReferralWithdrawnUsd,
      totalEvents: bonuses.length,
      levelTotals,
    },
    topReferrers,
    bonuses,
  };
}

function ensureDeveloperFeesArray() {
  if (!Array.isArray(devStore.developerFees)) {
    devStore.developerFees = [];
  }
  return devStore.developerFees;
}

async function getDeveloperFees(statusFilter = 'all') {
  await syncFromMySql();
  const feeRecords = ensureDeveloperFeesArray();
  const feeByUid = new Map(feeRecords.map((f) => [f.packageUid, f]));

  const activatedPackages = [...devStore.userPackages]
    .filter((p) => p.status !== 'pending_approval' && p.status !== 'rejected')
    .sort(
      (a, b) =>
        new Date(b.activatedAt || b.createdAt).getTime() -
        new Date(a.activatedAt || a.createdAt).getTime()
    );

  const allItems = activatedPackages.map((pkg) => {
    const packagePriceUsd = Number(pkg.amountUsd ?? pkg.priceUsd ?? 0);
    const feeUsd = Number((packagePriceUsd * 0.05).toFixed(2));
    const rec = feeByUid.get(pkg.uid);
    const feeStatus = rec?.status || 'unpaid';
    return {
      packageUid: pkg.uid,
      username: pkg.username,
      packageName: pkg.packageName,
      packageSlug: pkg.packageSlug,
      packagePriceUsd,
      packageStatus: pkg.status,
      activatedAt: pkg.activatedAt || pkg.createdAt,
      feePct: 5,
      feeUsd,
      feeStatus,
      receiptImage: rec?.receiptImage || null,
      referenceNote: rec?.referenceNote || '',
      submittedBy: rec?.submittedBy || '',
      submittedAt: rec?.submittedAt || null,
      approvedBy: rec?.approvedBy || '',
      approvedAt: rec?.approvedAt || null,
      rejectedBy: rec?.rejectedBy || '',
      rejectedAt: rec?.rejectedAt || null,
      rejectionReason: rec?.rejectionReason || '',
    };
  });

  const summary = {
    totalActivatedVolumeUsd: Number(
      allItems.reduce((sum, i) => sum + i.packagePriceUsd, 0).toFixed(2)
    ),
    totalFeeUsd: Number(allItems.reduce((sum, i) => sum + i.feeUsd, 0).toFixed(2)),
    totalPaidUsd: Number(
      allItems
        .filter((i) => i.feeStatus === 'paid')
        .reduce((sum, i) => sum + i.feeUsd, 0)
        .toFixed(2)
    ),
    totalPendingUsd: Number(
      allItems
        .filter((i) => i.feeStatus === 'pending')
        .reduce((sum, i) => sum + i.feeUsd, 0)
        .toFixed(2)
    ),
    totalUnpaidUsd: Number(
      allItems
        .filter((i) => i.feeStatus === 'unpaid')
        .reduce((sum, i) => sum + i.feeUsd, 0)
        .toFixed(2)
    ),
    counts: {
      all: allItems.length,
      unpaid: allItems.filter((i) => i.feeStatus === 'unpaid').length,
      pending: allItems.filter((i) => i.feeStatus === 'pending').length,
      paid: allItems.filter((i) => i.feeStatus === 'paid').length,
    },
  };

  const items =
    !statusFilter || statusFilter === 'all'
      ? allItems
      : allItems.filter((i) => i.feeStatus === statusFilter);

  return { summary, items };
}

async function submitDeveloperFeeProof(packageUid, { receiptImage, referenceNote = '', submittedBy = 'admin' } = {}) {
  await syncFromMySql();
  const pkg = devStore.userPackages.find((p) => p.uid === packageUid);
  if (!pkg || pkg.status === 'pending_approval' || pkg.status === 'rejected') {
    return { ok: false, message: 'Activated package not found.' };
  }
  if (!receiptImage) {
    return { ok: false, message: 'Please upload a payment proof photo.' };
  }

  const feeRecords = ensureDeveloperFeesArray();
  const existing = feeRecords.find((f) => f.packageUid === packageUid);
  if (existing && existing.status === 'paid') {
    return { ok: false, message: 'This developer fee has already been approved and paid.' };
  }
  if (existing && existing.status === 'pending') {
    return { ok: false, message: 'This developer fee is already pending Master Admin approval.' };
  }

  const feeUsd = Number((Number(pkg.amountUsd ?? pkg.priceUsd ?? 0) * 0.05).toFixed(2));
  const nowIso = new Date().toISOString();
  if (existing) {
    existing.feeUsd = feeUsd;
    existing.status = 'pending';
    existing.receiptImage = receiptImage;
    existing.referenceNote = String(referenceNote || '').trim();
    existing.submittedBy = String(submittedBy || 'admin').trim();
    existing.submittedAt = nowIso;
    existing.rejectionReason = '';
    existing.rejectedBy = '';
    existing.rejectedAt = null;
  } else {
    feeRecords.push({
      packageUid,
      feePct: 5,
      feeUsd,
      status: 'pending',
      receiptImage,
      referenceNote: String(referenceNote || '').trim(),
      submittedBy: String(submittedBy || 'admin').trim(),
      submittedAt: nowIso,
      approvedBy: '',
      approvedAt: null,
      rejectedBy: '',
      rejectedAt: null,
      rejectionReason: '',
    });
  }

  saveDevStore(devStore);
  const { items } = await getDeveloperFees('all');
  return { ok: true, item: items.find((i) => i.packageUid === packageUid) };
}

async function approveDeveloperFee(packageUid, { approvedBy = 'super_admin' } = {}) {
  await syncFromMySql();
  const feeRecords = ensureDeveloperFeesArray();
  const rec = feeRecords.find((f) => f.packageUid === packageUid);
  if (!rec || rec.status !== 'pending') {
    return { ok: false, message: 'Pending developer fee submission not found.' };
  }
  rec.status = 'paid';
  rec.approvedBy = String(approvedBy || 'super_admin').trim();
  rec.approvedAt = new Date().toISOString();
  saveDevStore(devStore);
  const { items } = await getDeveloperFees('all');
  return { ok: true, item: items.find((i) => i.packageUid === packageUid) };
}

async function rejectDeveloperFee(packageUid, { rejectedBy = 'super_admin', reason = '' } = {}) {
  await syncFromMySql();
  const feeRecords = ensureDeveloperFeesArray();
  const rec = feeRecords.find((f) => f.packageUid === packageUid);
  if (!rec || rec.status !== 'pending') {
    return { ok: false, message: 'Pending developer fee submission not found.' };
  }
  rec.status = 'unpaid';
  rec.rejectedBy = String(rejectedBy || 'super_admin').trim();
  rec.rejectedAt = new Date().toISOString();
  rec.rejectionReason = String(reason || 'Proof rejected by Master Admin.').trim();
  rec.receiptImage = null;
  saveDevStore(devStore);
  const { items } = await getDeveloperFees('all');
  return { ok: true, item: items.find((i) => i.packageUid === packageUid) };
}

async function getAdminSalesReport({ preset = 'today', startDate = '', endDate = '' } = {}) {
  await syncFromMySql();

  const now = new Date();
  let startMs = 0;
  let endMs = now.getTime();
  let rangeLabel = 'All Time';

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();

  if (preset === 'today') {
    startMs = startOfDay(now);
    endMs = endOfDay(now);
    rangeLabel = `Today (${now.toISOString().slice(0, 10)})`;
  } else if (preset === '7d') {
    const d7 = new Date(now);
    d7.setDate(d7.getDate() - 6);
    startMs = startOfDay(d7);
    endMs = endOfDay(now);
    rangeLabel = `Last 7 Days (${new Date(startMs).toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)})`;
  } else if (preset === '30d') {
    const d30 = new Date(now);
    d30.setDate(d30.getDate() - 29);
    startMs = startOfDay(d30);
    endMs = endOfDay(now);
    rangeLabel = `Last 30 Days (${new Date(startMs).toISOString().slice(0, 10)} to ${now.toISOString().slice(0, 10)})`;
  } else if (preset === 'custom' && startDate) {
    const s = new Date(`${String(startDate).trim()}T00:00:00`);
    const e = new Date(`${String(endDate || startDate).trim()}T23:59:59.999`);
    if (!Number.isNaN(s.getTime())) startMs = s.getTime();
    if (!Number.isNaN(e.getTime())) endMs = e.getTime();
    rangeLabel =
      endDate && endDate !== startDate
        ? `${startDate} to ${endDate}`
        : `${startDate}`;
  }

  syncPendingWithdrawalFees();

  const inRange = (iso) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) && t >= startMs && t <= endMs;
  };

  const isFreeReference = (ref) => {
    const text = String(ref || '');
    if (/\b(unpaid|not\s+paid|free)\b/i.test(text)) return true;
    if (/\bpaid\b/i.test(text)) return false;
    return /\b(company|vaultx|funded|from)\b|company|vaultx|funded|from/i.test(text);
  };

  const allUsers = await userRepo.getAllUsers();
  const byUsername = new Map(allUsers.map((u) => [String(u.username || '').toLowerCase(), u]));
  const byCode = new Map();
  for (const u of allUsers) {
    if (u.referral_code) byCode.set(String(u.referral_code).toUpperCase(), u);
    if (u.username) byCode.set(String(u.username).toUpperCase(), u);
  }

  const freeAccountUsers = new Set();
  const pkgByUid = new Map();
  for (const p of devStore.userPackages || []) {
    pkgByUid.set(p.uid, p);
    if (p.status !== 'rejected' && isFreeReference(p.paymentReference)) {
      freeAccountUsers.add(String(p.username || '').toLowerCase());
    }
  }

  const approvedDeposits = (devStore.userPackages || [])
    .filter((p) => p.status !== 'pending_approval' && p.status !== 'rejected')
    .filter((p) => inRange(p.activatedAt || p.createdAt))
    .map((p) => {
      const isFreeAccount = isFreeReference(p.paymentReference);
      const depositor = byUsername.get(String(p.username || '').toLowerCase());
      const refUser = depositor?.referred_by
        ? byCode.get(String(depositor.referred_by).toUpperCase())
        : null;
      const referrerUsername = refUser?.username || depositor?.referred_by || null;
      const referrerFullName = refUser
        ? `${refUser.first_name || ''} ${refUser.last_name || ''}`.trim()
        : null;
      const referrerIsFree = referrerUsername
        ? freeAccountUsers.has(String(referrerUsername).toLowerCase())
        : false;
      return {
        uid: p.uid,
        username: p.username,
        packageName: p.packageName,
        amountUsd: Number(p.amountUsd || 0),
        paymentMethod: p.paymentMethod || 'crypto',
        paymentReference: p.paymentReference || '—',
        receivingAccountLabel: p.receivingAccountLabel || '',
        lockedRatePhp: p.lockedRatePhp != null ? Number(p.lockedRatePhp) : null,
        totalDuePhp: p.totalDuePhp != null ? Number(p.totalDuePhp) : null,
        status: p.status,
        activatedAt: p.activatedAt || p.createdAt,
        isFreeAccount,
        referrerUsername,
        referrerFullName,
        referrerIsFree,
      };
    })
    .sort((a, b) => {
      if (a.isFreeAccount !== b.isFreeAccount) return a.isFreeAccount ? 1 : -1;
      return new Date(b.activatedAt) - new Date(a.activatedAt);
    });

  const withdrawals = (devStore.withdrawals || [])
    .filter((w) => inRange(w.createdAt))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((w) => {
      const pkg = w.packageUid ? pkgByUid.get(w.packageUid) : null;
      const isFreeAccount = pkg
        ? isFreeReference(pkg.paymentReference)
        : freeAccountUsers.has(String(w.username || '').toLowerCase());
      const amountUsd = Number(w.amountUsd || 0);
      const phpRate = w.phpRate != null ? Number(w.phpRate) : Number(devStore.settings?.phpRate || 58);
      const feePct = w.feePct != null ? Number(w.feePct) : 5;
      const feeUsd = w.feeUsd != null ? Number(w.feeUsd) : Number((amountUsd * (feePct / 100)).toFixed(2));
      const feePhp = w.feePhp != null ? Number(w.feePhp) : 50;
      const totalFeePhp = w.totalFeePhp != null
        ? Number(w.totalFeePhp)
        : Number((amountUsd * phpRate * (feePct / 100) + feePhp).toFixed(2));
      const netPhp = w.netPhp != null
        ? Number(w.netPhp)
        : Math.max(0, Number((amountUsd * phpRate - totalFeePhp).toFixed(2)));
      const netUsd = w.netUsd != null
        ? Number(w.netUsd)
        : Math.max(0, Number((netPhp / phpRate).toFixed(2)));
      return {
        id: w.id,
        username: w.username,
        packageUid: w.packageUid,
        packageName: w.packageName,
        amountUsd,
        payoutMethod: w.payoutMethod || 'USDT TRC20',
        payoutAccount: w.payoutAccount || '—',
        feePct,
        feeUsd,
        feePhp,
        totalFeePhp,
        netPhp,
        netUsd,
        phpRate,
        status: w.status || 'completed',
        createdAt: w.createdAt,
        completedAt: w.completedAt || null,
        isFreeAccount,
      };
    });

  const referralBonuses = (devStore.referralBonuses || []).filter((b) => inRange(b.createdAt));
  const profitDeposits = (devStore.adminProfitDeposits || []).filter((d) => inRange(d.createdAt));

  const paidDeposits = approvedDeposits.filter((d) => !d.isFreeAccount);
  const freeDeposits = approvedDeposits.filter((d) => d.isFreeAccount);

  const totalGrossSalesUsd = Number(
    approvedDeposits.reduce((s, p) => s + p.amountUsd, 0).toFixed(2)
  );
  const paidGrossSalesUsd = Number(
    paidDeposits.reduce((s, p) => s + p.amountUsd, 0).toFixed(2)
  );
  const freeGrossSalesUsd = Number(
    freeDeposits.reduce((s, p) => s + p.amountUsd, 0).toFixed(2)
  );
  const totalReferralsDistributedUsd = Number(
    referralBonuses.reduce((s, b) => s + Number(b.bonusUsd || 0), 0).toFixed(2)
  );
  const totalReferrals19PctUsd = Number((totalGrossSalesUsd * 0.19).toFixed(2));
  const netSalesAfterReferralsUsd = Number(
    (totalGrossSalesUsd - totalReferrals19PctUsd).toFixed(2)
  );
  const developerFee5PctUsd = Number((totalGrossSalesUsd * 0.05).toFixed(2));

  const paidWithdrawalsUsd = Number(
    withdrawals
      .filter((w) => w.status === 'completed' || w.status === 'paid')
      .reduce((s, w) => s + w.amountUsd, 0)
      .toFixed(2)
  );
  const pendingWithdrawalsUsd = Number(
    withdrawals
      .filter((w) => w.status === 'pending_approval')
      .reduce((s, w) => s + w.amountUsd, 0)
      .toFixed(2)
  );
  const totalWithdrawalAdminFeeUsd = Number(
    withdrawals.reduce((s, w) => s + Number(w.feeUsd || 0), 0).toFixed(2)
  );
  const totalWithdrawalFixedFeePhp = Number(
    withdrawals.reduce((s, w) => s + Number(w.feePhp || 50), 0).toFixed(2)
  );
  const totalWithdrawalNetPhp = Number(
    withdrawals.reduce((s, w) => s + Number(w.netPhp || 0), 0).toFixed(2)
  );
  const adminProfitDepositsUsd = Number(
    profitDeposits.reduce((s, d) => s + Number(d.amountUsd || 0), 0).toFixed(2)
  );

  return {
    preset,
    rangeLabel,
    generatedAt: now.toISOString(),
    summary: {
      approvedDepositsCount: approvedDeposits.length,
      paidDepositsCount: paidDeposits.length,
      freeDepositsCount: freeDeposits.length,
      totalGrossSalesUsd,
      paidGrossSalesUsd,
      freeGrossSalesUsd,
      totalReferrals19PctUsd,
      totalReferralsDistributedUsd,
      netSalesAfterReferralsUsd,
      developerFee5PctUsd,
      withdrawalsCount: withdrawals.length,
      paidWithdrawalsUsd,
      pendingWithdrawalsUsd,
      totalWithdrawalAdminFeeUsd,
      totalWithdrawalFixedFeePhp,
      totalWithdrawalNetPhp,
      adminProfitDepositsUsd,
      netPeriodCashflowUsd: Number(
        (totalGrossSalesUsd + adminProfitDepositsUsd - paidWithdrawalsUsd - totalReferralsDistributedUsd).toFixed(2)
      ),
    },
    approvedDeposits,
    withdrawals,
    profitDeposits,
  };
}

async function auditBalancesAndWithdrawals({ fix = false } = {}) {
  await syncFromMySql();
  const packageAnomalies = [];
  const rapidWithdrawals = [];
  let fixedCount = 0;

  for (const pkg of devStore.userPackages || []) {
    const totalEarned = Number(pkg.totalEarnedUsd || 0);
    const currentAvail = Number(pkg.availableProfitUsd || 0);
    const pkgWithdrawals = (devStore.withdrawals || []).filter(
      (w) => w.type !== 'referral' && w.packageUid === pkg.uid
    );
    const nonRejectedSum = Number(
      pkgWithdrawals
        .filter((w) => w.status !== 'rejected')
        .reduce((sum, w) => sum + Number(w.amountUsd || 0), 0)
        .toFixed(2)
    );
    const maxAllowed = Math.max(0, Number((totalEarned - nonRejectedSum).toFixed(2)));
    const excessUsd = Number((currentAvail - maxAllowed).toFixed(2));
    const hasOverWithdrawal = pkgWithdrawals.some(
      (w) => Number(w.amountUsd || 0) > totalEarned + 0.01
    );

    if (excessUsd > 0.01 || hasOverWithdrawal) {
      const entry = {
        uid: pkg.uid,
        username: pkg.username,
        packageName: pkg.packageName,
        principalUsd: Number(pkg.amountUsd || 0),
        daysElapsed: Number(pkg.daysElapsed || 0),
        totalEarnedUsd: totalEarned,
        currentAvailableUsd: currentAvail,
        nonRejectedWithdrawnUsd: nonRejectedSum,
        expectedAvailableUsd: maxAllowed,
        excessUsd,
        hasOverWithdrawal,
        withdrawals: pkgWithdrawals.map((w) => ({
          id: w.id,
          amountUsd: Number(w.amountUsd || 0),
          status: w.status,
          payoutMethod: w.payoutMethod,
          payoutAccount: w.payoutAccount,
          createdAt: w.createdAt,
        })),
      };
      packageAnomalies.push(entry);

      if (fix && excessUsd > 0.01) {
        pkg.availableProfitUsd = maxAllowed;
        fixedCount++;
      }
    }
  }

  // Detect rapid/concurrent withdrawal submissions (within 15 seconds for same user)
  const byUser = new Map();
  for (const w of devStore.withdrawals || []) {
    const u = String(w.username || '').toLowerCase();
    if (!byUser.has(u)) byUser.set(u, []);
    byUser.get(u).push(w);
  }
  for (const [u, list] of byUser.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const diffMs = new Date(curr.createdAt).getTime() - new Date(prev.createdAt).getTime();
      if (Number.isFinite(diffMs) && diffMs >= 0 && diffMs <= 15000) {
        rapidWithdrawals.push({
          username: u,
          gapMs: diffMs,
          first: { id: prev.id, packageUid: prev.packageUid, amountUsd: prev.amountUsd, status: prev.status, createdAt: prev.createdAt },
          second: { id: curr.id, packageUid: curr.packageUid, amountUsd: curr.amountUsd, status: curr.status, createdAt: curr.createdAt },
        });
      }
    }
  }

  if (fix && fixedCount > 0) {
    await saveDevStore(devStore);
  }

  return {
    auditedPackages: (devStore.userPackages || []).length,
    auditedWithdrawals: (devStore.withdrawals || []).length,
    packageAnomalies,
    rapidWithdrawals,
    fixedCount,
  };
}

async function getAutoSweepReport({ range = 'today', start = '', end = '' } = {}) {
  await syncFromMySql();
  const now = new Date();
  let startMs = 0;
  let endMs = Date.now() + 86400000;

  if (range === 'today') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    startMs = d.getTime();
    endMs = startMs + 86400000 - 1;
  } else if (range === '7d') {
    startMs = Date.now() - 7 * 86400000;
  } else if (range === '30d') {
    startMs = Date.now() - 30 * 86400000;
  } else if (range === 'custom') {
    if (start) startMs = new Date(`${start}T00:00:00`).getTime();
    if (end) endMs = new Date(`${end}T23:59:59.999`).getTime();
  }

  const isInstant = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  const items = (devStore.userPackages || [])
    .filter((p) => isInstant(p.paymentMethod) && (p.status === 'active' || p.status === 'completed'))
    .filter((p) => {
      const t = new Date(p.activatedAt || p.createdAt).getTime();
      return Number.isFinite(t) && t >= startMs && t <= endMs;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => {
      const principalUsd = Number(p.amountUsd || 0);
      const ratePhp = Number(p.lockedRatePhp || devStore.settings?.phpRate || 58);
      const paymentFeeUsd = Number((principalUsd * 0.02).toFixed(2));
      const referrals = (devStore.referralBonuses || [])
        .filter((b) => b.userPackageUid === p.uid)
        .sort((a, b) => Number(a.level || 0) - Number(b.level || 0))
        .map((b) => ({
          level: Number(b.level || 1),
          beneficiaryUsername: b.beneficiaryUsername,
          bonusUsd: Number(b.bonusUsd || 0),
        }));
      const referralUsd = Number(referrals.reduce((s, r) => s + r.bonusUsd, 0).toFixed(2));
      const devFeeUsd = Number((principalUsd * 0.05).toFixed(2));
      const netSweepUsd = Math.max(0, Number((principalUsd - referralUsd - devFeeUsd).toFixed(2)));
      const netSweepPhp = Number((netSweepUsd * ratePhp).toFixed(2));
      const sweepStatus = p.ttpayAutoSweep?.status || 'pending';
      return {
        uid: p.uid,
        username: p.username,
        packageName: p.packageName,
        paymentMethod: p.paymentMethod,
        principalUsd,
        paymentFeeUsd,
        referrals,
        referralUsd,
        devFeeUsd,
        netSweepUsd,
        netSweepPhp,
        sweepStatus,
        createdAt: p.createdAt,
      };
    });

  const unswept = items.filter((i) => !['completed', 'dispatched', 'sent'].includes(i.sweepStatus));
  const totals = {
    count: items.length,
    principalUsd: Number(items.reduce((s, i) => s + i.principalUsd, 0).toFixed(2)),
    paymentFeeUsd: Number(items.reduce((s, i) => s + i.paymentFeeUsd, 0).toFixed(2)),
    referralUsd: Number(items.reduce((s, i) => s + i.referralUsd, 0).toFixed(2)),
    devFeeUsd: Number(items.reduce((s, i) => s + i.devFeeUsd, 0).toFixed(2)),
    netSweepUsd: Number(unswept.reduce((s, i) => s + i.netSweepUsd, 0).toFixed(2)),
    netSweepPhp: Number(unswept.reduce((s, i) => s + i.netSweepPhp, 0).toFixed(2)),
  };

  return { items, totals };
}

async function runAutoSweepCycleNow(packageUids = null, payoutNotifyUrl = '') {
  await syncFromMySql();
  const isInstant = (m) => ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(m);
  const targets = (devStore.userPackages || []).filter((p) => {
    if (!isInstant(p.paymentMethod) || (p.status !== 'active' && p.status !== 'completed')) return false;
    if (p.ttpayAutoSweep && ['completed', 'dispatched', 'sent'].includes(p.ttpayAutoSweep.status)) {
      return false;
    }
    if (Array.isArray(packageUids) && packageUids.length > 0) {
      return packageUids.includes(p.uid);
    }
    return true;
  });

  if (targets.length === 0) {
    return { ok: false, message: 'No pending instant deposits selected for auto-sweep.' };
  }

  let dispatched = 0;
  let failed = 0;
  for (const pkg of targets) {
    const res = await executeTtpayAutoSweepForPackage(pkg, payoutNotifyUrl);
    if (res && ['dispatched', 'completed'].includes(res.status)) dispatched++;
    else failed++;
  }
  return {
    ok: true,
    message: `Auto-Sweep processed ${targets.length} order(s): ${dispatched} dispatched, ${failed} failed/skipped.`,
    dispatched,
    failed,
  };
}

async function auditSpecificUser(username) {
  await syncFromMySql();
  const cleanUser = String(username || '').trim().replace(/^@/, '').toLowerCase();
  if (!cleanUser) {
    return { ok: false, message: 'Please enter a username to audit.' };
  }

  const allUsers = await userRepo.getAllUsers();
  const user = allUsers.find((u) => String(u.username || '').toLowerCase() === cleanUser);
  if (!user) {
    return { ok: false, message: `User "@${cleanUser}" not found.` };
  }

  const byUsername = new Map(allUsers.map((u) => [String(u.username || '').toLowerCase(), u]));
  const byCode = new Map();
  for (const u of allUsers) {
    if (u.referral_code) byCode.set(String(u.referral_code).toUpperCase(), u);
    if (u.username) byCode.set(String(u.username).toUpperCase(), u);
  }

  const anomalies = [];

  // 1. Package Earnings & Balance Audit
  const userPkgs = (devStore.userPackages || []).filter(
    (p) => String(p.username || '').toLowerCase() === cleanUser
  );
  const packageAudits = userPkgs.map((pkg) => {
    const issues = [];
    const totalEarned = Number(pkg.totalEarnedUsd || 0);
    const currentAvail = Number(pkg.availableProfitUsd || 0);
    const maxCap = Number(pkg.maxEarningUsd || Number(pkg.amountUsd || 0) * 3);
    const pkgWds = (devStore.withdrawals || []).filter(
      (w) => w.type !== 'referral' && w.packageUid === pkg.uid
    );
    const nonRejectedSum = Number(
      pkgWds
        .filter((w) => w.status !== 'rejected')
        .reduce((s, w) => s + Number(w.amountUsd || 0), 0)
        .toFixed(2)
    );
    const expectedAvail = Math.max(0, Number((totalEarned - nonRejectedSum).toFixed(2)));

    if (currentAvail > expectedAvail + 0.01) {
      issues.push(`Available ($${currentAvail.toFixed(2)}) exceeds earned minus withdrawn ($${expectedAvail.toFixed(2)})`);
    }
    if (totalEarned > maxCap + 0.01) {
      issues.push(`Total earned ($${totalEarned.toFixed(2)}) exceeds max cap ($${maxCap.toFixed(2)})`);
    }
    if (pkgWds.some((w) => Number(w.amountUsd || 0) > totalEarned + 0.01)) {
      issues.push('Contains withdrawal request exceeding total earned profit');
    }
    if (
      ['gcash_instant', 'maya_instant', 'gotyme_instant'].includes(pkg.paymentMethod) &&
      (pkg.status === 'active' || pkg.status === 'completed') &&
      !pkg.ttpayVerified
    ) {
      issues.push('Instant deposit marked active without gateway verification flag');
    }

    for (const iss of issues) anomalies.push(`[Package ${pkg.uid}] ${iss}`);

    return {
      uid: pkg.uid,
      packageName: pkg.packageName,
      amountUsd: Number(pkg.amountUsd || 0),
      daysElapsed: Number(pkg.daysElapsed || 0),
      totalEarnedUsd: totalEarned,
      nonRejectedWithdrawnUsd: nonRejectedSum,
      currentAvailableUsd: currentAvail,
      expectedAvailableUsd: expectedAvail,
      status: pkg.status,
      verdict: issues.length === 0 ? 'CLEAN' : 'ANOMALY',
      issues,
    };
  });

  // 2. Referral Earnings Authenticity Audit
  const userBonuses = (devStore.referralBonuses || []).filter(
    (b) => String(b.beneficiaryUsername || '').toLowerCase() === cleanUser
  );
  const pkgByUid = new Map((devStore.userPackages || []).map((p) => [p.uid, p]));

  const referralAudits = userBonuses.map((b) => {
    const issues = [];
    const srcPkg = pkgByUid.get(b.userPackageUid);
    const srcUser = byUsername.get(String(b.sourceUsername || '').toLowerCase());

    if (!srcPkg) {
      issues.push('Source package does not exist (phantom/SQL-injected bonus)');
    } else if (srcPkg.status !== 'active' && srcPkg.status !== 'completed') {
      issues.push(`Source package status is "${srcPkg.status}" (not active/completed)`);
    }
    if (!srcUser) {
      issues.push('Source user does not exist');
    } else {
      // Verify genuine upline chain
      let cursor = srcUser;
      let foundLevel = null;
      for (let lvl = 1; lvl <= 4; lvl++) {
        if (!cursor?.referred_by) break;
        const upline = byCode.get(String(cursor.referred_by).toUpperCase());
        if (!upline) break;
        if (String(upline.username || '').toLowerCase() === cleanUser) {
          foundLevel = lvl;
          break;
        }
        cursor = upline;
      }
      if (foundLevel !== Number(b.level)) {
        issues.push(`Upline chain mismatch (recorded L${b.level}, actual L${foundLevel ?? 'none'})`);
      }
    }

    const levelPctMap = { 1: 10, 2: 5, 3: 3, 4: 1 };
    const expectedPct = levelPctMap[Number(b.level)] || 0;
    const expectedUsd = srcPkg ? Number(((Number(srcPkg.amountUsd || 0) * expectedPct) / 100).toFixed(2)) : 0;
    const actualUsd = Number(b.bonusUsd || 0);
    if (srcPkg && Math.abs(actualUsd - expectedUsd) > 0.02) {
      issues.push(`Bonus amount ($${actualUsd.toFixed(2)}) does not match expected $${expectedUsd.toFixed(2)} (${expectedPct}%)`);
    }

    for (const iss of issues) anomalies.push(`[Referral #${b.id} / ${b.userPackageUid}] ${iss}`);

    return {
      id: b.id,
      userPackageUid: b.userPackageUid,
      sourceUsername: b.sourceUsername,
      level: Number(b.level || 0),
      bonusPct: Number(b.bonusPct || 0),
      bonusUsd: actualUsd,
      expectedUsd,
      sourcePackageStatus: srcPkg?.status || 'MISSING',
      verdict: issues.length === 0 ? 'VERIFIED_REAL' : 'ANOMALY',
      issues,
    };
  });

  const refWithdrawals = (devStore.withdrawals || []).filter(
    (w) => w.type === 'referral' && String(w.username || '').toLowerCase() === cleanUser && w.status !== 'rejected'
  );
  const refWithdrawnUsd = Number(refWithdrawals.reduce((s, w) => s + Number(w.amountUsd || 0), 0).toFixed(2));
  const totalReferralUsd = Number(referralAudits.reduce((s, r) => s + r.bonusUsd, 0).toFixed(2));
  if (refWithdrawnUsd > totalReferralUsd + 0.01) {
    anomalies.push(`Referral withdrawn ($${refWithdrawnUsd.toFixed(2)}) exceeds total referral bonuses ($${totalReferralUsd.toFixed(2)})`);
  }

  return {
    ok: true,
    user: {
      username: user.username,
      fullName: `${user.first_name || ''} ${user.last_name || ''}`.trim(),
      email: user.email,
      role: user.role,
      status: user.status,
    },
    summary: {
      verdict: anomalies.length === 0 ? 'CLEAN' : 'ANOMALY_DETECTED',
      anomalyCount: anomalies.length,
      packagesCount: packageAudits.length,
      referralBonusesCount: referralAudits.length,
      totalReferralUsd,
      refWithdrawnUsd,
    },
    anomalies,
    packageAudits,
    referralAudits,
  };
}

module.exports = {
  getCatalogAndSettings,
  getAdminSalesReport,
  fetchLiveUsdtPhpRate,
  createRateLock,
  getAdminReferralAudit,
  getDeveloperFees,
  submitDeveloperFeeProof,
  approveDeveloperFee,
  rejectDeveloperFee,
  getReceivingMethods,
  addReceivingMethod,
  deleteReceivingMethod,
  getUserPackages,
  getPortfolioSummary,
  getUserWithdrawals,
  getUserTransactions,
  getUserNotifications,
  withdrawReferralEarnings,
  getReferralNetwork,
  getNetworkTree,
  getLeadershipJourney,
  getAdminLeadershipOverview,
  updateLeadershipConfig,
  approveLeadershipBonus,
  rejectLeadershipBonus,
  reEvaluateLeadershipBonuses,
  getAchievements,
  getEcosystemOverview,
  addAdminProfitDeposit,
  createPendingTreasuryJdpayOrder,
  verifyAndCreditTreasuryJdpayOrder,
  reconcilePendingTreasuryJdpayOrders,
  recordReferralClick,
  createPurchase,
  createTtpayInstantPurchase,
  verifyAndApproveTtpayOrder,
  syncUserPendingTtpayOrders,
  getTtpaySweepConfig,
  updateTtpaySweepConfig,
  retryTtpayAutoSweep,
  syncTtpayAutoSweepStatus,
  getTtpayMerchantWalletAndDirectPayouts,
  getJdpayBalanceAudit,
  applyJdpayBalanceAudit,
  executeAdminDirectTtpayPayout,
  handleTtpayPayoutCallback,
  approvePendingPackage,
  rejectPendingPackage,
  getAdminDeposits,
  getAdminDepositReceipt,
  getAdminWithdrawals,
  approveWithdrawal,
  rejectWithdrawal,
  simulateNextDay,
  withdrawPackageProfit,
  updatePlatformSettings,
  createCatalogPackage,
  updateCatalogPackage,
  deleteCatalogPackage,
  auditBalancesAndWithdrawals,
  auditSpecificUser,
  getAutoSweepReport,
  runAutoSweepCycleNow,
  ensureMySqlStore,
};

