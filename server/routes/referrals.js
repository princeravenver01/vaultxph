const express = require('express');
const pkgRepo = require('../repositories/packageRepository');

const router = express.Router();

router.get('/network', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const data = await pkgRepo.getReferralNetwork(username);
    return res.json(data);
  } catch (err) {
    console.error('Referral network error:', err);
    return res.status(500).json({ message: 'Unable to load referral network.' });
  }
});

router.get('/tree', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const tree = await pkgRepo.getNetworkTree(username);
    return res.json({ tree });
  } catch (err) {
    console.error('Network tree error:', err);
    return res.status(500).json({ message: 'Unable to load network tree.' });
  }
});

router.get('/leadership', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const data = await pkgRepo.getLeadershipJourney(username);
    return res.json(data);
  } catch (err) {
    console.error('Leadership error:', err);
    return res.status(500).json({ message: 'Unable to load leadership journey.' });
  }
});

router.get('/achievements', async (req, res) => {
  try {
    const username = String(req.query.username || '').trim();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const data = await pkgRepo.getAchievements(username);
    return res.json(data);
  } catch (err) {
    console.error('Achievements error:', err);
    return res.status(500).json({ message: 'Unable to load achievements.' });
  }
});

router.get('/ecosystem', async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const data = await pkgRepo.getEcosystemOverview();
    return res.json(data);
  } catch (err) {
    console.error('Ecosystem overview error:', err);
    return res.status(500).json({ message: 'Unable to load ecosystem metrics.' });
  }
});

router.get('/admin/audit', async (_req, res) => {
  try {
    const data = await pkgRepo.getAdminReferralAudit();
    return res.json(data);
  } catch (err) {
    console.error('Referral audit error:', err);
    return res.status(500).json({ message: 'Unable to load referral audit.' });
  }
});

router.post('/click', async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code) {
      return res.status(400).json({ message: 'Referral code is required.' });
    }
    const clicks = await pkgRepo.recordReferralClick(code);
    return res.json({ clicks });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to record click.' });
  }
});

router.post('/withdraw', async (req, res) => {
  try {
    const { username, payoutMethod, payoutAccount, otp, rateLockId } = req.body || {};
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const result = await pkgRepo.withdrawReferralEarnings(username, {
      payoutMethod,
      payoutAccount,
      otp,
      rateLockId,
    });
    if (!result.ok) {
      return res.status(400).json({ message: result.message });
    }
    return res.json({
      message: `Withdrew $${result.withdrawn.toFixed(2)} from Referral Network earnings.`,
      item: result.item,
    });
  } catch (err) {
    return res.status(500).json({ message: 'Unable to withdraw referral earnings.' });
  }
});

module.exports = router;

