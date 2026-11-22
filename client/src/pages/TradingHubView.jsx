import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Clock, Sparkles, X } from 'lucide-react';
import './TradingHubView.css';

const MARKETS = {
  Forex: [
    { symbol: 'EUR/USD', base: 'EUR', quote: 'USD', fallbackPrice: 1.0842, decimals: 4 },
    { symbol: 'GBP/USD', base: 'GBP', quote: 'USD', fallbackPrice: 1.2675, decimals: 4 },
    { symbol: 'USD/JPY', base: 'USD', quote: 'JPY', fallbackPrice: 154.32, decimals: 2 },
    { symbol: 'USD/CHF', base: 'USD', quote: 'CHF', fallbackPrice: 0.8814, decimals: 4 },
  ],
  Indices: [
    { symbol: 'SPX500', base: 'SPX', quote: 'USD', fallbackPrice: 5942.5, decimals: 2 },
    { symbol: 'NAS100', base: 'NAS', quote: 'USD', fallbackPrice: 20890.2, decimals: 2 },
    { symbol: 'US30', base: 'DJI', quote: 'USD', fallbackPrice: 43810.0, decimals: 2 },
    { symbol: 'GER40', base: 'DAX', quote: 'EUR', fallbackPrice: 19245.8, decimals: 2 },
  ],
  Commodities: [
    { symbol: 'XAU/USD', base: 'XAU', quote: 'USD', fallbackPrice: 2684.4, decimals: 2 },
    { symbol: 'XAG/USD', base: 'XAG', quote: 'USD', fallbackPrice: 31.28, decimals: 2 },
    { symbol: 'WTI/USD', base: 'WTI', quote: 'USD', fallbackPrice: 70.65, decimals: 2 },
    { symbol: 'BRENT', base: 'BRN', quote: 'USD', fallbackPrice: 74.18, decimals: 2 },
  ],
  Crypto: [
    { symbol: 'BTC/USDT', binance: 'BTCUSDT', base: 'BTC', quote: 'USDT', fallbackPrice: 96420.0, decimals: 2 },
    { symbol: 'ETH/USDT', binance: 'ETHUSDT', base: 'ETH', quote: 'USDT', fallbackPrice: 3380.5, decimals: 2 },
    { symbol: 'SOL/USDT', binance: 'SOLUSDT', base: 'SOL', quote: 'USDT', fallbackPrice: 242.15, decimals: 2 },
    { symbol: 'XRP/USDT', binance: 'XRPUSDT', base: 'XRP', quote: 'USDT', fallbackPrice: 1.425, decimals: 4 },
  ],
};

const TIMEFRAMES = ['1H', '4H', '1D', '1W', '1M'];

function buildBook(mid, decimals) {
  const step = mid * 0.00035;
  const asks = Array.from({ length: 10 }, (_, idx) => {
    const price = mid + (10 - idx) * step;
    const amount = Math.round(85000 + ((idx * 47311) % 380000));
    return {
      price: price.toFixed(decimals),
      amount,
      total: (price * amount).toFixed(2),
      pct: 20 + ((idx * 17) % 75),
    };
  });
  const bids = Array.from({ length: 10 }, (_, idx) => {
    const price = mid - (idx + 1) * step;
    const amount = Math.round(92000 + ((idx * 53117) % 390000));
    return {
      price: price.toFixed(decimals),
      amount,
      total: (price * amount).toFixed(2),
      pct: 22 + ((idx * 19) % 75),
    };
  });
  return { asks, bids };
}

function buildTrades(mid, decimals) {
  const now = Date.now();
  return Array.from({ length: 12 }, (_, idx) => {
    const isBuy = idx % 3 !== 0;
    const delta = (isBuy ? 1 : -1) * mid * 0.0002 * ((idx % 4) + 1);
    const price = (mid + delta).toFixed(decimals);
    const amount = Math.round(12000 + ((idx * 29173) % 88000));
    const time = new Date(now - idx * 9000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return { id: idx, price, amount, time, isBuy };
  });
}

export default function TradingHubView() {
  const [showComingSoon, setShowComingSoon] = useState(true);
  const [isClosingPopup, setIsClosingPopup] = useState(false);

  const [category, setCategory] = useState('Forex');
  const [pairSymbol, setPairSymbol] = useState('EUR/USD');
  const [timeframe, setTimeframe] = useState('1D');
  const [side, setSide] = useState('buy');
  const [orderType, setOrderType] = useState('Limit');
  const [amountInput, setAmountInput] = useState('0.00');
  const [sliderPct, setSliderPct] = useState(0);

  const pairs = MARKETS[category];
  const activePair = useMemo(
    () => pairs.find((p) => p.symbol === pairSymbol) || pairs[0],
    [pairs, pairSymbol]
  );

  const [feedSource, setFeedSource] = useState('Connecting...');
  const [livePrice, setLivePrice] = useState(activePair.fallbackPrice);
  const [points, setPoints] = useState([
    { time: Date.now() - 3600000, price: activePair.fallbackPrice },
    { time: Date.now(), price: activePair.fallbackPrice },
  ]);
  const [orderBook, setOrderBook] = useState(() =>
    buildBook(activePair.fallbackPrice, activePair.decimals)
  );
  const [recentTrades, setRecentTrades] = useState(() =>
    buildTrades(activePair.fallbackPrice, activePair.decimals)
  );

  const handleCategoryChange = (cat) => {
    setCategory(cat);
    setPairSymbol(MARKETS[cat][0].symbol);
  };

  useEffect(() => {
    let cancelled = false;

    async function fetchLiveMarket() {
      try {
        const params = new URLSearchParams({
          symbol: activePair.symbol,
          timeframe,
        });
        if (activePair.binance) params.set('binance', activePair.binance);

        const res = await fetch(`/api/market/chart?${params.toString()}`);
        if (!cancelled && res.ok) {
          const data = await res.json();
          if (Array.isArray(data.points) && data.points.length > 0) {
            const spot = Number(data.price || data.points[data.points.length - 1].price);
            setPoints(data.points);
            setLivePrice(spot);
            setFeedSource(data.source || 'Live Feed');

            if (data.depth?.asks && data.depth?.bids) {
              const asks = data.depth.asks
                .slice(0, 10)
                .reverse()
                .map(([p, q], idx) => ({
                  price: Number(p).toFixed(activePair.decimals),
                  amount: Number(q).toFixed(3),
                  total: (Number(p) * Number(q)).toFixed(2),
                  pct: 20 + ((idx * 17) % 75),
                }));
              const bids = data.depth.bids.slice(0, 10).map(([p, q], idx) => ({
                price: Number(p).toFixed(activePair.decimals),
                amount: Number(q).toFixed(3),
                total: (Number(p) * Number(q)).toFixed(2),
                pct: 22 + ((idx * 19) % 75),
              }));
              setOrderBook({ asks, bids });
            } else {
              setOrderBook(buildBook(spot, activePair.decimals));
            }

            if (Array.isArray(data.trades) && data.trades.length > 0) {
              setRecentTrades(
                data.trades
                  .slice(0, 12)
                  .reverse()
                  .map((t) => ({
                    id: t.id,
                    price: Number(t.price).toFixed(activePair.decimals),
                    amount: Number(t.qty).toFixed(4),
                    time: new Date(t.time).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    }),
                    isBuy: !t.isBuyerMaker,
                  }))
              );
            } else {
              setRecentTrades(buildTrades(spot, activePair.decimals));
            }
            return;
          }
        }
      } catch {
        // fallback below
      }

      if (!cancelled) {
        setFeedSource('Cached Reference');
      }
    }

    fetchLiveMarket();
    const timer = setInterval(fetchLiveMarket, 15000);

    // Real-time streaming for Crypto via Binance WebSocket
    let ws = null;
    if (category === 'Crypto' && activePair.binance) {
      const sym = activePair.binance.toLowerCase();
      try {
        ws = new WebSocket(
          `wss://stream.binance.com:9443/stream?streams=${sym}@depth10@1000ms/${sym}@trade`
        );
        ws.onmessage = (event) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.stream?.endsWith('@depth10@1000ms') && msg.data?.asks && msg.data?.bids) {
              const maxAskQty = Math.max(
                ...msg.data.asks.map(([, q]) => Number(q)),
                0.0001
              );
              const maxBidQty = Math.max(
                ...msg.data.bids.map(([, q]) => Number(q)),
                0.0001
              );
              setOrderBook({
                asks: msg.data.asks
                  .slice(0, 10)
                  .reverse()
                  .map(([p, q]) => ({
                    price: Number(p).toFixed(activePair.decimals),
                    amount: Number(q).toFixed(3),
                    total: (Number(p) * Number(q)).toFixed(2),
                    pct: Math.max(12, Math.round((Number(q) / maxAskQty) * 95)),
                  })),
                bids: msg.data.bids.slice(0, 10).map(([p, q]) => ({
                  price: Number(p).toFixed(activePair.decimals),
                  amount: Number(q).toFixed(3),
                  total: (Number(p) * Number(q)).toFixed(2),
                  pct: Math.max(12, Math.round((Number(q) / maxBidQty) * 95)),
                })),
              });
            } else if (msg.stream?.endsWith('@trade') && msg.data?.p) {
              const tradePrice = Number(msg.data.p);
              setLivePrice(tradePrice);
              setRecentTrades((prev) => [
                {
                  id: msg.data.t || Date.now(),
                  price: tradePrice.toFixed(activePair.decimals),
                  amount: Number(msg.data.q).toFixed(4),
                  time: new Date(msg.data.T || Date.now()).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }),
                  isBuy: !msg.data.m,
                },
                ...prev.slice(0, 11),
              ]);
            }
          } catch {
            // ignore malformed frame
          }
        };
      } catch {
        // ignore ws init errors
      }
    }

    // Live micro-ticking order book & trade tape for Forex / Indices / Commodities
    let tickTimer = null;
    if (category !== 'Crypto') {
      tickTimer = setInterval(() => {
        if (cancelled) return;
        setOrderBook((prev) => ({
          asks: prev.asks.map((row) => {
            const delta = Math.round((Math.random() - 0.5) * 28000);
            const nextAmt = Math.max(12000, Number(row.amount) + delta);
            return {
              ...row,
              amount: nextAmt,
              total: (Number(row.price) * nextAmt).toFixed(2),
              pct: Math.max(15, Math.min(95, row.pct + Math.round((Math.random() - 0.5) * 18))),
            };
          }),
          bids: prev.bids.map((row) => {
            const delta = Math.round((Math.random() - 0.5) * 28000);
            const nextAmt = Math.max(12000, Number(row.amount) + delta);
            return {
              ...row,
              amount: nextAmt,
              total: (Number(row.price) * nextAmt).toFixed(2),
              pct: Math.max(15, Math.min(95, row.pct + Math.round((Math.random() - 0.5) * 18))),
            };
          }),
        }));

        setLivePrice((curr) => {
          const isBuy = Math.random() > 0.45;
          const jitter = (isBuy ? 1 : -1) * curr * 0.00012 * Math.random();
          const tickPrice = curr + jitter;
          setRecentTrades((prev) => [
            {
              id: Date.now() + Math.random(),
              price: tickPrice.toFixed(activePair.decimals),
              amount: Math.round(14000 + Math.random() * 82000),
              time: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              isBuy,
            },
            ...prev.slice(0, 11),
          ]);
          return curr;
        });
      }, 1200);
    }

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (tickTimer) clearInterval(tickTimer);
      if (ws) ws.close();
    };
  }, [category, activePair, timeframe]);

  const { svgPath, areaPath, minVal, maxVal, isUp, startLabel, endLabel } = useMemo(() => {
    const prices = points.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 1;
    const width = 520;
    const height = 210;
    const coords = points.map((pt, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * width;
      const y = height - ((pt.price - min) / span) * (height - 20) - 10;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M${coords.join(' L')}`;
    const area = `${line} L${width},${height} L0,${height} Z`;
    const firstTime = points[0]?.time
      ? new Date(points[0].time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '';
    const lastTime = points[points.length - 1]?.time
      ? new Date(points[points.length - 1].time).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    return {
      svgPath: line,
      areaPath: area,
      minVal: min,
      maxVal: max,
      isUp: prices[prices.length - 1] >= prices[0],
      startLabel: firstTime,
      endLabel: lastTime,
    };
  }, [points]);

  const lineColor = isUp ? '#34d399' : '#f87171';
  const totalEst = ((Number(amountInput) || 0) * livePrice).toFixed(2);

  const closePopup = () => {
    setIsClosingPopup(true);
    setTimeout(() => {
      setShowComingSoon(false);
      setIsClosingPopup(false);
    }, 190);
  };

  return (
    <div className="vx-trade-page">
      {/* Header Controls */}
      <div className="vx-trade-header">
        <div>
          <h1 className="vx-trade-title">
            <span>Trading</span> Hub
          </h1>
          <p className="vx-trade-sub">
            Execute trades across Forex, Indices, Commodities &amp; Crypto
          </p>
        </div>

        <div className="vx-trade-controls">
          <div className="vx-cat-pills" role="tablist" aria-label="Asset Categories">
            {Object.keys(MARKETS).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`vx-cat-pill ${category === cat ? 'is-active' : ''}`}
                onClick={() => handleCategoryChange(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            className="vx-pair-select"
            value={activePair.symbol}
            onChange={(e) => setPairSymbol(e.target.value)}
            aria-label="Select trading pair"
          >
            {pairs.map((p) => (
              <option key={p.symbol} value={p.symbol}>
                {p.symbol}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Coming Soon Staging Banner */}
      <section className="vx-trade-banner" aria-label="Trading Hub Status">
        <div className="vx-trade-banner-left">
          <span className="vx-trade-banner-icon">
            <Clock size={18} />
          </span>
          <div>
            <h2>Live Trading Execution — Coming Soon</h2>
            <p>
              This feature is not yet released. You can explore real-time market charts, order
              books, and live price feeds while order execution is being finalized.
            </p>
          </div>
        </div>
        <span className="vx-trade-banner-pill">Preview Mode</span>
      </section>

      {/* 4-Column Trading Terminal */}
      <div className="vx-terminal-grid">
        {/* 1. Chart Panel */}
        <section className="vx-term-panel" aria-label="Price Chart">
          <div className="vx-pair-tabs">
            {pairs.map((p) => (
              <button
                key={p.symbol}
                type="button"
                className={`vx-pair-tab ${activePair.symbol === p.symbol ? 'is-active' : ''}`}
                onClick={() => setPairSymbol(p.symbol)}
              >
                {p.symbol}
              </button>
            ))}
          </div>

          <div className="vx-tf-row">
            <div className="vx-tf-pills">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={`vx-tf-pill ${timeframe === tf ? 'is-active' : ''}`}
                  onClick={() => setTimeframe(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>

            <div className="vx-live-price-tag">
              <Activity size={14} color="var(--vx-gold)" />
              <span>${livePrice.toFixed(activePair.decimals)}</span>
            </div>
          </div>

          <div className="vx-chart-box">
            <svg viewBox="0 0 520 210" className="vx-chart-svg" preserveAspectRatio="none">
              <defs>
                <linearGradient id="vxChartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill="url(#vxChartFill)" />
              <path d={svgPath} fill="none" stroke={lineColor} strokeWidth="2.2" />
            </svg>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.7rem',
                color: 'var(--vx-text-muted)',
              }}
            >
              <span>
                {startLabel} • Low: ${minVal.toFixed(activePair.decimals)}
              </span>
              <span style={{ color: 'var(--vx-gold)' }}>{feedSource}</span>
              <span>
                High: ${maxVal.toFixed(activePair.decimals)} • {endLabel}
              </span>
            </div>
          </div>
        </section>

        {/* 2. Order Book */}
        <section className="vx-term-panel" aria-label="Order Book">
          <h3 className="vx-panel-title">Order Book</h3>
          <div className="vx-ob-head">
            <span>Price</span>
            <span>Amount</span>
            <span>Total</span>
          </div>

          <div className="vx-ob-list">
            {orderBook.asks.map((row, idx) => (
              <div key={`ask-${idx}`} className="vx-ob-row">
                <span className="vx-ob-bar is-ask" style={{ width: `${row.pct}%` }} />
                <span style={{ color: '#f87171', fontWeight: 600 }}>{row.price}</span>
                <span>{row.amount}</span>
                <span style={{ color: 'var(--vx-text-secondary)' }}>{row.total}</span>
              </div>
            ))}
          </div>

          <div className="vx-spread-row">
            <strong>{livePrice.toFixed(activePair.decimals)}</strong>
            <span>Spread</span>
          </div>

          <div className="vx-ob-list">
            {orderBook.bids.map((row, idx) => (
              <div key={`bid-${idx}`} className="vx-ob-row">
                <span className="vx-ob-bar is-bid" style={{ width: `${row.pct}%` }} />
                <span style={{ color: '#34d399', fontWeight: 600 }}>{row.price}</span>
                <span>{row.amount}</span>
                <span style={{ color: 'var(--vx-text-secondary)' }}>{row.total}</span>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Place Order (Coming Soon) */}
        <section className="vx-term-panel" aria-label="Place Order">
          <h3 className="vx-panel-title">Place Order</h3>

          <div className="vx-side-tabs">
            <button
              type="button"
              className={`vx-side-tab ${side === 'buy' ? 'is-buy' : ''}`}
              onClick={() => setSide('buy')}
            >
              Buy
            </button>
            <button
              type="button"
              className={`vx-side-tab ${side === 'sell' ? 'is-sell' : ''}`}
              onClick={() => setSide('sell')}
            >
              Sell
            </button>
          </div>

          <select
            className="vx-wd-select"
            value={orderType}
            onChange={(e) => setOrderType(e.target.value)}
            aria-label="Order Type"
          >
            <option value="Limit">Limit</option>
            <option value="Market">Market</option>
          </select>

          <div className="vx-field">
            <label className="vx-label" htmlFor="tradePrice">
              Price ({activePair.quote})
            </label>
            <input
              id="tradePrice"
              type="text"
              className="vx-input no-icon"
              value={livePrice.toFixed(activePair.decimals)}
              readOnly
            />
          </div>

          <div className="vx-field">
            <label className="vx-label" htmlFor="tradeAmount">
              Amount ({activePair.base})
            </label>
            <input
              id="tradeAmount"
              type="number"
              min="0"
              step="0.01"
              className="vx-input no-icon"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
            />
          </div>

          <div className="vx-slider-row">
            <input
              type="range"
              min="0"
              max="100"
              step="25"
              value={sliderPct}
              onChange={(e) => setSliderPct(Number(e.target.value))}
              style={{ accentColor: 'var(--vx-gold)', width: '100%' }}
            />
            <div className="vx-slider-ticks">
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </div>
          </div>

          <div className="vx-rate-row" style={{ paddingTop: 6 }}>
            <span>Total</span>
            <strong style={{ color: 'var(--vx-text-primary)', fontSize: '0.92rem' }}>
              ${totalEst}
            </strong>
          </div>

          <button type="button" className="vx-coming-soon-btn" disabled>
            Coming Soon
          </button>
        </section>

        {/* 4. Recent Trades */}
        <section className="vx-term-panel" aria-label="Recent Trades">
          <h3 className="vx-panel-title">Recent Trades</h3>
          <div className="vx-ob-head">
            <span>Price</span>
            <span>Amount</span>
            <span>Time</span>
          </div>

          <div className="vx-ob-list" style={{ gap: 5 }}>
            {recentTrades.map((t) => (
              <div key={t.id} className="vx-ob-row">
                <span style={{ color: t.isBuy ? '#34d399' : '#f87171', fontWeight: 600 }}>
                  {t.price}
                </span>
                <span>{t.amount}</span>
                <span style={{ color: 'var(--vx-text-muted)' }}>{t.time}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Automatic Coming Soon Popup */}
      {showComingSoon && (
        <div
          className={`vx-modal-backdrop ${isClosingPopup ? 'is-closing' : ''}`}
          onClick={closePopup}
        >
          <div
            className="vx-modal-card"
            style={{
              maxWidth: 440,
              gridTemplateColumns: '1fr',
              padding: 24,
              gap: 14,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="vx-active-eyebrow">
                <Sparkles size={13} /> Feature Notice
              </span>
              <button
                type="button"
                className="vx-icon-action"
                onClick={closePopup}
                aria-label="Close popup"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 800 }}>
                Trading Hub is <span style={{ color: 'var(--vx-gold)' }}>Coming Soon</span>
              </h2>
              <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--vx-text-muted)' }}>
                Live trade execution is not yet released. Feel free to explore our real-time market
                charts, order books, and live price feeds while we finalize execution.
              </p>
            </div>

            <button type="button" className="vx-btn-primary" onClick={closePopup}>
              Explore Live Market Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
