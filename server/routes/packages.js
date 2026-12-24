const express = require('express');
const pkgRepo = require('../repositories/packageRepository');
const userRepo = require('../repositories/userRepository');

const router = express.Router();

router.get('/catalog', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getCatalogAndSettings();
    return res.json(data);
  } catch (err) {
    console.error('Catalog error:', err);
    return res.status(500).json({ message: 'Unable to load packages.' });
  }
});

router.get('/my', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const items = await pkgRepo.getUserPackages(username);
    return res.json({ items });
  } catch (err) {
    console.error('My packages error:', err);
    return res.status(500).json({ message: 'Unable to load user packages.' });
  }
});

router.get('/portfolio', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const summary = await pkgRepo.getPortfolioSummary(username);
    return res.json(summary);
  } catch (err) {
    console.error('Portfolio summary error:', err);
    return res.status(500).json({ message: 'Unable to load portfolio vault.' });
  }
});

router.get('/receiving-methods', async (_req, res) => {
  try {
    const methods = await pkgRepo.getReceivingMethods();
    return res.json({ methods });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load receiving methods.' });
  }
});

router.post('/admin/receiving-methods', async (req, res) => {
  try {
    const result = await pkgRepo.addReceivingMethod(req.body || {});
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.status(201).json({
      message: 'Receiving account added.',
      item: result.item,
      methods: result.methods,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to save receiving account.' });
  }
});

router.delete('/admin/receiving-methods/:channel/:id', async (req, res) => {
  try {
    const result = await pkgRepo.deleteReceivingMethod(req.params.channel, req.params.id);
    if (!result.ok) {
      return res.status(404).json({ message: result.message });
    }
    return res.json({ message: 'Receiving account removed.', methods: result.methods });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to delete receiving account.' });
  }
});

router.post('/rate-lock', async (req, res) => {
  try {
    const { username, packageSlug } = req.body || {};
    const lock = await pkgRepo.createRateLock({ username, packageSlug });
    return res.json(lock);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to fetch live USDT/PHP rate.' });
  }
});

router.post('/purchase', async (req, res) => {
  try {
    const {
      username,
      packageSlug,
      customAmountUsd,
      rateLockId,
      paymentMethod,
      paymentReference,
      receiptImage,
      receivingAccountLabel,
    } = req.body || {};
    if (!username || !packageSlug || !paymentMethod) {
      return res.status(400).json({ message: 'Missing required purchase fields.' });
    }
    if (!['crypto', 'gcash', 'gotyme', 'crypto_trc20'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Unsupported payment method. Use Crypto, GCash, or GoTyme.' });
    }
    if (!String(paymentReference || '').trim()) {
      return res.status(400).json({ message: 'Please enter the Transaction Hash / Reference Number.' });
    }
    if (!receiptImage) {
      return res.status(400).json({ message: 'Please upload your payment receipt screenshot.' });
    }

    const record = await pkgRepo.createPurchase({
      username,
      packageSlug,
      customAmountUsd,
      rateLockId,
      paymentMethod,
      paymentReference,
      receiptImage,
      receivingAccountLabel,
    });

    const label =
      paymentMethod === 'gcash'
        ? 'GCash'
        : paymentMethod === 'gotyme'
          ? 'GoTyme'
          : 'Crypto';

    return res.status(201).json({
      message: `${label} deposit proof submitted. Awaiting Admin approval for Day 1 activation.`,
      item: record,
    });
  } catch (err) {
    console.error('Purchase error:', err);
    return res.status(500).json({ message: err.message || 'Unable to process package purchase.' });
  }
});

function buildCallbackUrl(req, endpointPath) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return host ? `${proto}://${host}${endpointPath}` : '';
}

router.post('/ttpay/create', async (req, res) => {
  try {
    const { username, packageSlug, customAmountUsd, rateLockId, paymentReference, paymentMethod } = req.body || {};
    if (!username || !packageSlug) {
      return res.status(400).json({ message: 'Missing required purchase fields.' });
    }
    const notifyUrl = process.env.TTPAY_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/callback');

    const result = await pkgRepo.createTtpayInstantPurchase({
      username,
      packageSlug,
      customAmountUsd,
      rateLockId,
      paymentReference,
      paymentMethod,
      notifyUrl,
    });

    return res.status(201).json({
      message: 'GCash Instant checkout created. Complete payment to activate Day 1 automatically.',
      ...result,
    });
  } catch (err) {
    console.error('TTpay create error:', err);
    return res.status(500).json({ message: err.message || 'Unable to create GCash Instant checkout.' });
  }
});

router.post('/ttpay/check-order', async (req, res) => {
  try {
    const { outTradeNo, username } = req.body || {};
    if (!outTradeNo) {
      return res.status(400).json({ message: 'outTradeNo is required.' });
    }
    const payoutNotifyUrl = process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const result = await pkgRepo.verifyAndApproveTtpayOrder({ outTradeNo, username, payoutNotifyUrl });
    if (result.reason === 'order_not_found' || result.reason === 'forbidden') {
      return res.status(404).json({ message: result.message || 'Order not found.', ...result });
    }
    return res.json(result);
  } catch (err) {
    console.error('TTpay check-order error:', err);
    return res.status(500).json({ message: err.message || 'Unable to verify GCash Instant order.' });
  }
});

router.post('/ttpay/sync-pending', async (req, res) => {
  try {
    const { username } = req.body || {};
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const result = await pkgRepo.syncUserPendingTtpayOrders(username);
    return res.json(result);
  } catch (err) {
    console.error('TTpay sync-pending error:', err);
    return res.status(500).json({ message: 'Unable to sync pending GCash Instant orders.' });
  }
});

router.post('/ttpay/callback', async (req, res) => {
  try {
    const payload = req.body || {};
    const receivedSign = req.headers['sign'] || payload.sign || '';
    const outTradeNo = String(
      payload.order_id || payload.out_trade_no || payload.merchant_order_no || payload.orderId || ''
    ).trim();

    if (outTradeNo.startsWith('TRES-')) {
      const tresResult = await pkgRepo.verifyAndCreditTreasuryJdpayOrder({
        outTradeNo,
        callbackPayload: payload,
        skipOverview: true,
      });
      if (!tresResult.ok && tresResult.reason === 'missing_out_trade_no') {
        return res.status(400).type('text/plain').send(tresResult.reason);
      }
      return res.status(200).type('text/plain').send('ok');
    }

    const payoutNotifyUrl = process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const result = await pkgRepo.verifyAndApproveTtpayOrder({
      outTradeNo,
      callbackPayload: payload,
      receivedSign,
      payoutNotifyUrl,
    });

    if (['missing_signature', 'signature_mismatch', 'app_id_mismatch', 'amount_mismatch', 'missing_out_trade_no', 'order_not_found'].includes(result.reason)) {
      console.warn('[TTpay Callback Rejected]', result.reason, outTradeNo);
      return res.status(400).type('text/plain').send(result.reason);
    }

    return res.status(200).type('text/plain').send('ok');
  } catch (err) {
    console.error('TTpay callback error:', err);
    return res.status(500).type('text/plain').send('error');
  }
});

router.post('/ttpay/payout-callback', async (req, res) => {
  try {
    const payload = req.body || {};
    const receivedSign = req.headers['sign'] || payload.sign || '';
    const result = await pkgRepo.handleTtpayPayoutCallback(payload, receivedSign);
    if (!result.ok) {
      return res.status(400).type('text/plain').send(result.reason || 'error');
    }
    return res.status(200).type('text/plain').send('ok');
  } catch (err) {
    console.error('TTpay payout callback error:', err);
    return res.status(500).type('text/plain').send('error');
  }
});

router.get('/admin/ttpay-sweep-config', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getTtpaySweepConfig();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load TTpay auto-sweep settings.' });
  }
});

const handleUpdateTtpaySweepConfig = async (req, res) => {
  try {
    const config = await pkgRepo.updateTtpaySweepConfig(req.body || {});
    return res.json({ message: 'TTpay Auto-Sweep settings saved.', config });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to save TTpay auto-sweep settings.' });
  }
};

router.put('/admin/ttpay-sweep-config', handleUpdateTtpaySweepConfig);
router.post('/admin/ttpay-sweep-config', handleUpdateTtpaySweepConfig);

router.get('/admin/ttpay-sweep-history', async (req, res) => {
  try {
    const actorRole = String(req.query.actorRole || '').trim();
    if (actorRole !== 'super_admin') {
      return res.status(403).json({ message: 'Auto-Sweep history is restricted to Master Admin.' });
    }
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getTtpaySweepConfig();
    return res.json({ logs: data.logs || [], summary: data.summary || {} });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load TTpay auto-sweep history.' });
  }
});

router.post('/admin/ttpay-sweep-retry/:uid', async (req, res) => {
  try {
    const payoutNotifyUrl = process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const result = await pkgRepo.retryTtpayAutoSweep(req.params.uid, payoutNotifyUrl);
    return res.json({ message: 'Auto-sweep processed.', autoSweep: result });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to retry auto-sweep.' });
  }
});

router.post('/admin/ttpay-sweep-sync/:uid', async (req, res) => {
  try {
    const result = await pkgRepo.syncTtpayAutoSweepStatus(req.params.uid);
    return res.json({ message: `Auto-sweep status: ${result.status}.`, autoSweep: result });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to sync auto-sweep status.' });
  }
});

router.get('/admin/ttpay-direct-payouts', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getTtpayMerchantWalletAndDirectPayouts();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load TTpay merchant wallet.' });
  }
});

router.post('/admin/ttpay-direct-payout', async (req, res) => {
  try {
    const payoutNotifyUrl =
      process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const item = await pkgRepo.executeAdminDirectTtpayPayout({
      ...(req.body || {}),
      payoutNotifyUrl,
    });
    return res.status(201).json({
      message: `Disbursed ₱${Number(item.amountPhp).toLocaleString()} to ${item.channel} (${item.accountNumber}) via TTpay.`,
      item,
    });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to execute TTpay direct withdrawal.' });
  }
});

router.post('/admin/super-direct-payout', async (req, res) => {
  try {
    const { totpCode, adminUsername, ...rest } = req.body || {};
    const actor = String(adminUsername || req.user?.username || req.user?.email || '').trim();
    const userRepo = require('../repositories/userRepository');
    const totp = require('../utils/totp');
    const fullUser = actor ? await userRepo.findByUsername(actor) : null;
    if (!fullUser || fullUser.status === 'suspended' || fullUser.role !== 'super_admin') {
      return res.status(403).json({ message: 'Super Admin access required.' });
    }
    if (!totpCode || !String(totpCode).trim()) {
      return res.status(400).json({ message: 'Google Authenticator OTP is required.' });
    }
    if (!fullUser.two_factor_secret) {
      return res.status(400).json({ message: 'Google Authenticator is not enabled on this Super Admin account.' });
    }
    if (!totp.verifyTotp(fullUser.two_factor_secret, String(totpCode).trim())) {
      return res.status(400).json({ message: 'Invalid Google Authenticator OTP.' });
    }
    const payoutNotifyUrl =
      process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const item = await pkgRepo.executeAdminDirectTtpayPayout({
      ...rest,
      adminUsername: fullUser.username || 'super_admin',
      payoutNotifyUrl,
    });
    return res.status(201).json({
      message: `Disbursed ₱${Number(item.amountPhp).toLocaleString()} to ${item.channel} (${item.accountNumber}) via JDPay.`,
      item,
    });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to execute Super Admin direct withdrawal.' });
  }
});

router.get('/admin/security-audit', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const report = await pkgRepo.auditBalancesAndWithdrawals({ fix: false });
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to run security audit.' });
  }
});

router.post('/admin/security-audit/fix', async (_req, res) => {
  try {
    const report = await pkgRepo.auditBalancesAndWithdrawals({ fix: true });
    return res.json({ message: `Fixed ${report.fixedCount} package balance anomaly(ies).`, ...report });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to fix balance anomalies.' });
  }
});

router.get('/admin/auditor', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const username = String(req.query.username || '').trim();
    const report = await pkgRepo.auditSpecificUser(username);
    if (!report.ok) return res.status(404).json(report);
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to run user audit.' });
  }
});

router.get('/admin/autosweep-report', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const { range = 'today', start = '', end = '' } = req.query || {};
    const data = await pkgRepo.getAutoSweepReport({ range, start, end });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load Auto-Sweep report.' });
  }
});

router.post('/admin/autosweep-run', async (req, res) => {
  try {
    const { packageUids } = req.body || {};
    const uids = Array.isArray(packageUids) && packageUids.length > 0 ? packageUids : null;
    const payoutNotifyUrl =
      process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const result = await pkgRepo.runAutoSweepCycleNow(uids, payoutNotifyUrl);
    if (!result.ok) return res.status(400).json({ message: result.message });
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ message: err?.message || 'Unable to run Auto-Sweep cycle.' });
  }
});

router.post('/:uid/approve', async (req, res) => {
  try {
    const item = await pkgRepo.approvePendingPackage(req.params.uid);
    if (!item) {
      return res.status(404).json({ message: 'Pending package not found.' });
    }
    return res.json({ message: 'Package approved. Day 1 started.', item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to approve package.' });
  }
});

router.post('/:uid/reject', async (req, res) => {
  try {
    const { reason } = req.body || {};
    const item = await pkgRepo.rejectPendingPackage(req.params.uid, reason);
    if (!item) {
      return res.status(404).json({ message: 'Pending package not found.' });
    }
    return res.json({ message: 'Deposit proof rejected.', item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to reject package.' });
  }
});

router.get('/admin/deposits', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    const items = await pkgRepo.getAdminDeposits(status);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load deposit approvals.' });
  }
});

router.get('/admin/deposits/:uid/receipt', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getAdminDepositReceipt(req.params.uid);
    if (!data) {
      return res.status(404).json({ message: 'Deposit record not found.' });
    }
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load receipt image.' });
  }
});

router.post('/:uid/simulate-day', async (req, res) => {
  try {
    const item = await pkgRepo.simulateNextDay(req.params.uid);
    if (!item) {
      return res.status(404).json({ message: 'Active package not found.' });
    }
    return res.json({ message: `Day ${item.daysElapsed} accrued.`, item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to simulate day.' });
  }
});

router.get('/withdrawals', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const items = await pkgRepo.getUserWithdrawals(username);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load withdrawals.' });
  }
});

router.get('/transactions', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const data = await pkgRepo.getUserTransactions(username);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load transactions.' });
  }
});

router.get('/notifications', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const data = await pkgRepo.getUserNotifications(username);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load notifications.' });
  }
});

router.post('/:uid/withdraw', async (req, res) => {
  try {
    const { payoutMethod, payoutAccount, otp, rateLockId } = req.body || {};
    const result = await pkgRepo.withdrawPackageProfit(req.params.uid, {
      payoutMethod,
      payoutAccount,
      otp,
      rateLockId,
    });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Withdrawal of $${result.withdrawn.toFixed(2)} from ${result.record.packageName} is now processing.`,
      item: result.record,
      withdrawal: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to withdraw profit.' });
  }
});

// Admin Withdrawal Approvals
router.get('/admin/withdrawals', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    const items = await pkgRepo.getAdminWithdrawals(status);
    return res.json({ items });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load withdrawal requests.' });
  }
});

router.post('/admin/withdrawals/:id/approve', async (req, res) => {
  try {
    const { receiptImage, referenceNote, disbursementMode } = req.body || {};
    const payoutNotifyUrl =
      process.env.TTPAY_PAYOUT_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/payout-callback');
    const result = await pkgRepo.approveWithdrawal(req.params.id, {
      receiptImage,
      referenceNote,
      disbursementMode,
      payoutNotifyUrl,
    });
    if (result?.notFound) {
      return res.status(404).json({ message: 'Pending withdrawal not found.' });
    }
    if (!result?.ok) {
      return res.status(400).json({ message: result?.message || 'Unable to disburse withdrawal.', item: result?.item });
    }
    const item = result.item;
    const tradeMsg = item.ttpayDisbursement?.tradeNo
      ? ` Auto-disbursed ₱${Number(item.netPhp || 0).toLocaleString()} via TTpay (Trade: ${item.ttpayDisbursement.tradeNo}).`
      : '';
    return res.json({ message: `Withdrawal ${item.id} approved and completed.${tradeMsg}`, item });
  } catch (err) {
    console.error('Approve withdrawal error:', err);
    return res.status(500).json({ message: err.message || 'Unable to approve withdrawal.' });
  }
});

router.get('/admin/jdpay-balance-audit', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getJdpayBalanceAudit();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Unable to run JDPay balance audit.' });
  }
});

router.post('/admin/jdpay-balance-audit/apply', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.applyJdpayBalanceAudit({
      ...(req.body || {}),
      actorUsername: req.session?.user?.username || 'master',
    });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Unable to apply JDPay balance audit.' });
  }
});

router.post('/admin/treasury-jdpay-deposit', async (req, res) => {
  try {
    const amountUsd = Number(req.body?.amountUsd || 0);
    const note = String(req.body?.note || '').trim() || 'Treasury JDPay Deposit';
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return res.status(400).json({ message: 'Please enter a valid USD amount.' });
    }
    const { settings } = await pkgRepo.getCatalogAndSettings();
    const phpRate = Number(settings?.phpRate || 58);
    const chargePhp = Number((amountUsd * phpRate * 1.02).toFixed(2));
    if (chargePhp < 100) {
      return res.status(400).json({ message: `Minimum JDPay deposit is ₱100.00 (current with 2% fee: ₱${chargePhp.toFixed(2)}).` });
    }
    const { JdpayGateway } = require('../services/jdpayGateway');
    const gateway = new JdpayGateway();
    const outTradeNo = `TRES-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const notifyUrl = process.env.TTPAY_NOTIFY_URL || buildCallbackUrl(req, '/api/packages/ttpay/callback');
    const returnUrl = buildCallbackUrl(req, '/admin');
    const order = await gateway.createDeposit({
      order_id: outTradeNo,
      amount: chargePhp,
      bank_code: 'gcash',
      callback_url: notifyUrl,
      return_url: returnUrl,
    });
    const payUrl = order?.data?.pay_url || order?.pay_url || '';
    const qrCode = order?.data?.qr_code || order?.qr_code || '';
    if (!order || !payUrl) {
      return res.status(400).json({ message: order?.message || 'Unable to create JDPay treasury deposit.' });
    }
    await pkgRepo.createPendingTreasuryJdpayOrder({
      outTradeNo,
      amountUsd,
      note,
      chargePhp,
      phpRate,
      adminUsername: req.session?.user?.username || 'admin',
    });
    return res.status(201).json({
      outTradeNo,
      payUrl,
      qrCode,
      chargePhp,
      amountUsd,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Unable to create JDPay treasury deposit.' });
  }
});

const handleTreasuryJdpayVerify = async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const outTradeNo = String(req.body?.outTradeNo || req.query.outTradeNo || '').trim();
    if (!outTradeNo) {
      return res.status(400).json({ verified: false, message: 'Please provide a JDPay Order ID (e.g. TRES-...).' });
    }
    const result = await pkgRepo.verifyAndCreditTreasuryJdpayOrder({
      outTradeNo,
      adminUsername: req.session?.user?.username || 'admin',
    });
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ verified: false, message: err.message || 'Unable to verify JDPay treasury deposit.' });
  }
};

router.get('/admin/treasury-jdpay-verify', handleTreasuryJdpayVerify);
router.post('/admin/treasury-jdpay-verify', handleTreasuryJdpayVerify);

router.post('/admin/deposit-profit', async (req, res) => {
  try {
    const result = await pkgRepo.addAdminProfitDeposit({
      ...(req.body || {}),
      adminUsername: req.session?.user?.username || 'admin',
    });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.status(201).json({
      message: `Deposited $${result.item.amountUsd.toFixed(2)} generated profit to treasury.`,
      item: result.item,
      overview: result.overview,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to record profit deposit.' });
  }
});

router.post('/admin/withdrawals/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body || {};
    const item = await pkgRepo.rejectWithdrawal(req.params.id, reason);
    if (!item) {
      return res.status(404).json({ message: 'Pending withdrawal not found.' });
    }
    return res.json({ message: `Withdrawal ${item.id} rejected and funds restored.`, item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to reject withdrawal.' });
  }
});

// Admin Dynamic Package CRUD & Platform Settings
const handleUpdatePlatformSettings = async (req, res) => {
  try {
    const settings = await pkgRepo.updatePlatformSettings(req.body || {});
    return res.json({ message: 'Platform settings saved.', settings });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to save platform settings.' });
  }
};

router.put('/admin/settings', handleUpdatePlatformSettings);
router.post('/admin/settings', handleUpdatePlatformSettings);

router.post('/admin/packages', async (req, res) => {
  try {
    const {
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
    } = req.body || {};
    if (!name?.trim() || (!allowCustomAmount && !priceUsd) || startingRate === undefined || maxRate === undefined) {
      return res.status(400).json({ message: 'Name, price (or custom amount range), starting rate, and max rate are required.' });
    }
    const pkg = await pkgRepo.createCatalogPackage({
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
    });
    return res.status(201).json({ message: `${pkg.name} package created.`, package: pkg });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to create package.' });
  }
});

router.put('/admin/packages/:slug', async (req, res) => {
  try {
    const pkg = await pkgRepo.updateCatalogPackage(req.params.slug, req.body || {});
    if (!pkg) {
      return res.status(404).json({ message: 'Package not found.' });
    }
    return res.json({ message: `${pkg.name} package updated.`, package: pkg });
  } catch (err) {
    return res.status(400).json({ message: err.message || 'Unable to update package.' });
  }
});

router.delete('/admin/packages/:slug', async (req, res) => {
  try {
    const deleted = await pkgRepo.deleteCatalogPackage(req.params.slug);
    if (!deleted) {
      return res.status(404).json({ message: 'Package not found.' });
    }
    return res.json({ message: 'Package deleted from catalog. Existing user purchases remain immutable.' });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to delete package.' });
  }
});

// Admin Developer 5% Fee Monitoring & Master Admin Approval
router.get('/admin/developer-fees', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    const data = await pkgRepo.getDeveloperFees(status);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load developer fees.' });
  }
});

router.post('/admin/developer-fees/:uid/submit', async (req, res) => {
  try {
    const { receiptImage, referenceNote, submittedBy } = req.body || {};
    const result = await pkgRepo.submitDeveloperFeeProof(req.params.uid, {
      receiptImage,
      referenceNote,
      submittedBy,
    });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `5% developer fee proof submitted for ${result.item.packageName}. Pending Master Admin approval.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to submit developer fee proof.' });
  }
});

async function verifyMasterAdminActor(username) {
  const clean = String(username || '').trim();
  if (!clean) return false;
  const user = await userRepo.findByUsername(clean);
  return Boolean(user && user.status !== 'suspended' && user.role === 'super_admin');
}

router.post('/admin/developer-fees/:uid/approve', async (req, res) => {
  try {
    const { actorRole, approvedBy } = req.body || {};
    if (actorRole !== 'super_admin' || !(await verifyMasterAdminActor(approvedBy))) {
      return res.status(403).json({ message: 'Only the Master Admin (super_admin) can approve developer fee payouts.' });
    }
    const result = await pkgRepo.approveDeveloperFee(req.params.uid, { approvedBy });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Developer 5% fee for ${result.item.packageName} approved as Paid.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to approve developer fee.' });
  }
});

router.post('/admin/developer-fees/:uid/reject', async (req, res) => {
  try {
    const { actorRole, rejectedBy, reason } = req.body || {};
    if (actorRole !== 'super_admin' || !(await verifyMasterAdminActor(rejectedBy))) {
      return res.status(403).json({ message: 'Only the Master Admin (super_admin) can reject developer fee payouts.' });
    }
    const result = await pkgRepo.rejectDeveloperFee(req.params.uid, { rejectedBy, reason });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Developer 5% fee submission rejected and returned to Unpaid.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to reject developer fee.' });
  }
});

router.get('/admin/sales-report', async (req, res) => {
  try {
    const preset = String(req.query.preset || 'today');
    const startDate = String(req.query.startDate || '');
    const endDate = String(req.query.endDate || '');
    const report = await pkgRepo.getAdminSalesReport({ preset, startDate, endDate });
    return res.json(report);
  } catch (err) {
    console.error('Sales report error:', err);
    return res.status(500).json({ message: 'Unable to generate sales report.' });
  }
});

router.get('/admin/leadership', async (req, res) => {
  try {
    const status = String(req.query.status || 'all');
    const data = await pkgRepo.getAdminLeadershipOverview(status);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ message: 'Unable to load leadership bonuses.' });
  }
});

router.put('/admin/leadership/config', async (req, res) => {
  try {
    const result = await pkgRepo.updateLeadershipConfig(req.body || {});
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({ message: 'Leadership split configuration saved.', config: result.config });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to save leadership configuration.' });
  }
});

router.post('/admin/leadership/evaluate', async (_req, res) => {
  try {
    const created = await pkgRepo.reEvaluateLeadershipBonuses();
    return res.json({
      message: created.length
        ? `Found ${created.length} newly qualified leadership ${created.length === 1 ? 'bonus' : 'bonuses'} for review.`
        : 'All qualified members are already up to date.',
      created,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to evaluate leadership ranks.' });
  }
});

router.post('/admin/leadership/:id/approve', async (req, res) => {
  try {
    const { approvedBy } = req.body || {};
    const result = await pkgRepo.approveLeadershipBonus(req.params.id, { approvedBy });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Approved $${result.item.bonusUsd.toFixed(2)} ${result.item.rankName} bonus for @${result.item.username}.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to approve leadership bonus.' });
  }
});

router.post('/admin/leadership/:id/reject', async (req, res) => {
  try {
    const { rejectedBy, reason } = req.body || {};
    const result = await pkgRepo.rejectLeadershipBonus(req.params.id, { rejectedBy, reason });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Rejected ${result.item.rankName} bonus for @${result.item.username}.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to reject leadership bonus.' });
  }
});

module.exports = router;

