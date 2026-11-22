const express = require('express');

const router = express.Router();

const YAHOO_MAP = {
  'EUR/USD': 'EURUSD=X',
  'GBP/USD': 'GBPUSD=X',
  'USD/JPY': 'USDJPY=X',
  'USD/CHF': 'USDCHF=X',
  SPX500: '^GSPC',
  NAS100: '^NDX',
  US30: '^DJI',
  GER40: '^GDAXI',
  'XAU/USD': 'GC=F',
  'XAG/USD': 'SI=F',
  'WTI/USD': 'CL=F',
  BRENT: 'BZ=F',
};

const TF_YAHOO = {
  '1H': { range: '1d', interval: '2m' },
  '4H': { range: '5d', interval: '15m' },
  '1D': { range: '1d', interval: '15m' },
  '1W': { range: '5d', interval: '1h' },
  '1M': { range: '1mo', interval: '1d' },
};

const TF_BINANCE = {
  '1H': '1m',
  '4H': '5m',
  '1D': '15m',
  '1W': '1h',
  '1M': '4h',
};

router.get('/chart', async (req, res) => {
  const symbol = String(req.query.symbol || 'EUR/USD');
  const timeframe = String(req.query.timeframe || '1D');
  const binanceSymbol = req.query.binance ? String(req.query.binance) : '';

  try {
    if (binanceSymbol) {
      const interval = TF_BINANCE[timeframe] || '15m';
      const [kRes, dRes, tRes] = await Promise.all([
        fetch(`https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=48`),
        fetch(`https://api.binance.com/api/v3/depth?symbol=${binanceSymbol}&limit=10`),
        fetch(`https://api.binance.com/api/v3/trades?symbol=${binanceSymbol}&limit=12`),
      ]);
      if (kRes.ok) {
        const klines = await kRes.json();
        const points = klines.map((k) => ({
          time: Number(k[0]),
          price: Number(k[4]),
        }));
        const depth = dRes.ok ? await dRes.json() : null;
        const trades = tRes.ok ? await tRes.json() : null;
        return res.json({
          source: 'Binance Public API',
          points,
          price: points[points.length - 1]?.price || null,
          depth,
          trades,
        });
      }
    }

    const yahooTicker = YAHOO_MAP[symbol];
    if (yahooTicker) {
      const cfg = TF_YAHOO[timeframe] || TF_YAHOO['1D'];
      const yUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        yahooTicker
      )}?range=${cfg.range}&interval=${cfg.interval}`;
      const yRes = await fetch(yUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (yRes.ok) {
        const yData = await yRes.json();
        const result = yData?.chart?.result?.[0];
        const timestamps = result?.timestamp || [];
        const closes = result?.indicators?.quote?.[0]?.close || [];
        const points = [];
        for (let i = 0; i < timestamps.length; i++) {
          if (closes[i] !== null && closes[i] !== undefined) {
            points.push({
              time: timestamps[i] * 1000,
              price: Number(closes[i]),
            });
          }
        }
        const livePrice = result?.meta?.regularMarketPrice || points[points.length - 1]?.price;
        if (points.length > 0) {
          return res.json({
            source: 'Yahoo Finance Market Feed',
            points: points.slice(-48),
            price: Number(livePrice),
          });
        }
      }
    }

    return res.status(502).json({ message: 'Live market feed temporarily unavailable.' });
  } catch (err) {
    console.error('Market proxy error:', err.message);
    return res.status(502).json({ message: 'Unable to reach market feed.' });
  }
});

module.exports = router;

