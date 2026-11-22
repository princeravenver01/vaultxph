const express = require('express');
const pkgRepo = require('../repositories/packageRepository');

const router = express.Router();

router.get('/catalog', async (_req, res) => {
  try {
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

router.post('/purchase', async (req, res) => {
  try {
    const { username, packageSlug, paymentMethod, paymentReference, receiptImage } = req.body || {};
    if (!username || !packageSlug || !paymentMethod) {
      return res.status(400).json({ message: 'Missing required purchase fields.' });
    }
    if (paymentMethod === 'crypto_trc20') {
      if (!String(paymentReference || '').trim()) {
        return res.status(400).json({ message: 'Please enter the TRC20 Transaction Hash (TXID).' });
      }
      if (!receiptImage) {
        return res.status(400).json({ message: 'Please upload your USDT payment receipt photo.' });
      }
    }

    const record = await pkgRepo.createPurchase({
      username,
      packageSlug,
      paymentMethod,
      paymentReference,
      receiptImage,
    });

    return res.status(201).json({
      message:
        record.status === 'active'
          ? 'Payment confirmed. Package is now Active (Day 1).'
          : `${paymentMethod === 'gcash_api' ? 'GCash' : 'Crypto'} deposit submitted. Awaiting Admin approval for Day 1 activation.`,
      item: record,
    });
  } catch (err) {
    console.error('Purchase error:', err);
    return res.status(500).json({ message: err.message || 'Unable to process package purchase.' });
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

router.post('/:uid/withdraw', async (req, res) => {
  try {
    const { payoutMethod, payoutAccount, otp } = req.body || {};
    const result = await pkgRepo.withdrawPackageProfit(req.params.uid, {
      payoutMethod,
      payoutAccount,
      otp,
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
    const item = await pkgRepo.approveWithdrawal(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Pending withdrawal not found.' });
    }
    return res.json({ message: `Withdrawal ${item.id} approved and completed (1000/1000).`, item });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to approve withdrawal.' });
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
router.put('/admin/settings', async (req, res) => {
  try {
    const settings = await pkgRepo.updatePlatformSettings(req.body || {});
    return res.json({ message: 'Platform settings saved.', settings });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to save platform settings.' });
  }
});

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
    } = req.body || {};
    if (!name?.trim() || !priceUsd || startingRate === undefined || maxRate === undefined) {
      return res.status(400).json({ message: 'Name, price, starting rate, and max rate are required.' });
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
    return res.status(500).json({ message: 'Unable to update package.' });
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

module.exports = router;

