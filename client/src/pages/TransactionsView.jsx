import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Search,
  XCircle,
} from 'lucide-react';

export default function TransactionsView() {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [data, setData] = useState({
    totalDepositedUsd: 0,
    totalWithdrawnUsd: 0,
    pendingCount: 0,
    items: [],
  });
  const [filter, setFilter] = useState('all'); // 'all' | 'deposit' | 'withdrawal' | 'pending'
  const [query, setQuery] = useState('');

  const loadTransactions = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/packages/transactions?username=${encodeURIComponent(username)}`
      );
      if (res.ok) {
        setData(await res.json());
      }
    } catch (err) {
      console.error('Failed to load transactions:', err);
    }
  }, [username]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data.items || []).filter((tx) => {
      if (filter === 'deposit' && tx.type !== 'deposit') return false;
      if (filter === 'withdrawal' && tx.type !== 'withdrawal') return false;
      if (filter === 'pending' && tx.status !== 'pending_approval') return false;
      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        tx.title.toLowerCase().includes(q) ||
        tx.channel.toLowerCase().includes(q) ||
        String(tx.reference || '').toLowerCase().includes(q)
      );
    });
  }, [data.items, filter, query]);

  return (
    <div className="vx-ov-page">
      {/* Hero Summary */}
      <section className="vx-vault-hero">
        <div>
          <div className="vx-active-eyebrow">
            <ArrowLeftRight size={13} /> Financial Ledger
          </div>
          <h1>
            Transaction <span style={{ color: 'var(--vx-gold)' }}>History</span>
          </h1>
          <p>All package deposits, crypto proofs, and package/referral withdrawals in one place.</p>
        </div>

        <div className="vx-active-kpis">
          <div className="vx-kpi-chip">
            <span>Total Deposited</span>
            <strong>${Number(data.totalDepositedUsd).toLocaleString()}</strong>
          </div>
          <div className="vx-kpi-chip">
            <span>Total Withdrawn</span>
            <strong style={{ color: 'var(--vx-success)' }}>
              ${Number(data.totalWithdrawnUsd).toFixed(2)}
            </strong>
          </div>
          <div className="vx-kpi-chip">
            <span>Pending Deposits</span>
            <strong style={{ color: 'var(--vx-warning)' }}>{data.pendingCount}</strong>
          </div>
        </div>
      </section>

      {/* Filters & Search */}
      <div className="vx-section-bar">
        <div className="vx-cat-pills" role="tablist" aria-label="Filter Transactions">
          {[
            { id: 'all', label: `All (${data.items.length})` },
            { id: 'deposit', label: 'Deposits' },
            { id: 'withdrawal', label: 'Withdrawals' },
            { id: 'pending', label: `Pending (${data.pendingCount})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`vx-cat-pill ${filter === t.id ? 'is-active' : ''}`}
              onClick={() => setFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="vx-input-wrap" style={{ width: 260, maxWidth: '100%' }}>
          <span className="vx-input-icon">
            <Search size={14} />
          </span>
          <input
            type="text"
            className="vx-input"
            style={{ height: 36, fontSize: '0.8rem' }}
            placeholder="Search ID, TXID, channel..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Transactions Table */}
      <section className="vx-vault-ledger" aria-label="Transactions Ledger">
        {filteredItems.length === 0 ? (
          <div
            style={{
              padding: '22px 16px',
              borderRadius: 12,
              textAlign: 'center',
              border: '1px dashed var(--vx-border-strong)',
              color: 'var(--vx-text-muted)',
              fontSize: '0.84rem',
            }}
          >
            No transactions match your current filter.
          </div>
        ) : (
          <div className="vx-ledger-table">
            <div className="vx-ledger-row is-header">
              <span>Type &amp; ID</span>
              <span>Description</span>
              <span>Channel &amp; Ref</span>
              <span>Amount</span>
              <span>Date</span>
              <span>Status</span>
            </div>

            {filteredItems.map((tx) => {
              const isDeposit = tx.type === 'deposit';
              return (
                <div key={`${tx.type}-${tx.id}`} className="vx-ledger-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      className="vx-ref-kpi-icon"
                      style={{
                        color: isDeposit ? 'var(--vx-gold)' : 'var(--vx-success)',
                        background: isDeposit
                          ? 'rgba(226, 193, 133, 0.12)'
                          : 'rgba(52, 211, 153, 0.12)',
                      }}
                    >
                      {isDeposit ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <div>
                      <strong style={{ textTransform: 'capitalize' }}>{tx.type}</strong>
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--vx-text-muted)',
                          fontFamily: 'ui-monospace, monospace',
                        }}
                      >
                        {tx.id}
                      </div>
                    </div>
                  </div>

                  <span>{tx.title}</span>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600 }}>{tx.channel}</div>
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--vx-text-muted)',
                        fontFamily: 'ui-monospace, monospace',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 160,
                      }}
                      title={tx.reference}
                    >
                      {tx.reference}
                    </div>
                  </div>

                  <strong style={{ color: isDeposit ? 'var(--vx-gold)' : 'var(--vx-success)' }}>
                    {isDeposit ? '' : '-'}${Number(tx.amountUsd).toFixed(2)}
                  </strong>

                  <span style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                    {new Date(tx.createdAt).toLocaleString()}
                  </span>

                  <div>
                    {(tx.status === 'active' || tx.status === 'completed' || tx.status === 'paid') && (
                      <span className="vx-live-pill">
                        <CheckCircle2 size={11} />{' '}
                        {tx.status === 'paid'
                          ? 'Paid'
                          : tx.status === 'completed'
                            ? 'Completed'
                            : 'Active'}
                      </span>
                    )}
                    {tx.status === 'pending_approval' && (
                      <span className="vx-status-pending">
                        <Clock size={11} /> Pending
                      </span>
                    )}
                    {tx.status === 'rejected' && (
                      <span
                        className="vx-status-pending"
                        style={{
                          background: 'rgba(248, 113, 113, 0.14)',
                          color: 'var(--vx-error)',
                          borderColor: 'rgba(248, 113, 113, 0.3)',
                        }}
                      >
                        <XCircle size={11} /> Rejected
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

