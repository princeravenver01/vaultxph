import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Copy, Wallet, XCircle } from 'lucide-react';

export default function AdminWithdrawalApprovals() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('pending_approval'); // 'pending_approval' | 'completed' | 'rejected' | 'all'
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      showToast(`Copied "${text}" to clipboard.`);
    } catch {
      showToast('Unable to copy automatically.');
    }
  };

  const loadWithdrawals = useCallback(async () => {
    try {
      const res = await fetch('/api/packages/admin/withdrawals?status=all');
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } catch (err) {
      console.error('Failed to load withdrawals:', err);
    }
  }, []);

  useEffect(() => {
    loadWithdrawals();
  }, [loadWithdrawals]);

  const counts = useMemo(() => {
    return {
      pending_approval: items.filter((i) => (i.status || 'completed') === 'pending_approval').length,
      completed: items.filter((i) => (i.status || 'completed') === 'completed').length,
      rejected: items.filter((i) => i.status === 'rejected').length,
      all: items.length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((i) => (i.status || 'completed') === filter);
  }, [items, filter]);

  const handleApprove = async (id) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/packages/admin/withdrawals/${id}/approve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Withdrawal approved.');
        await loadWithdrawals();
      }
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async (id) => {
    const reason = window.prompt('Enter rejection reason (optional):', 'Invalid destination or verification required');
    if (reason === null) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/packages/admin/withdrawals/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Withdrawal rejected and funds restored.');
        await loadWithdrawals();
      }
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="vx-ov-page">
      {toast && (
        <div className="vx-alert is-info" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{toast}</span>
        </div>
      )}

      <section className="vx-ov-hero">
        <div>
          <div className="vx-active-eyebrow">
            <Wallet size={13} /> Payout Governance
          </div>
          <h1>
            Withdrawal <span>Approvals</span>
          </h1>
          <p>
            Review and approve member USDT (TRC20) and GCash withdrawal requests. Pending
            withdrawals display live progress until approved here.
          </p>
        </div>

        <div className="vx-cat-pills" role="tablist" aria-label="Filter Withdrawals">
          {[
            { id: 'pending_approval', label: `Pending (${counts.pending_approval})` },
            { id: 'completed', label: `Approved (${counts.completed})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
            { id: 'all', label: `All (${counts.all})` },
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
      </section>

      <section className="vx-vault-ledger" aria-label="Withdrawal Requests">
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
            No withdrawal requests in this category.
          </div>
        ) : (
          <div className="vx-ledger-table">
            <div className="vx-ledger-row is-header">
              <span>Withdrawal ID</span>
              <span>Member</span>
              <span>Source</span>
              <span>Amount</span>
              <span>Channel &amp; Account</span>
              <span>Status / Action</span>
            </div>

            {filteredItems.map((w) => {
              const st = w.status || 'completed';
              return (
                <div key={w.id} className="vx-ledger-row">
                  <div>
                    <strong>{w.id}</strong>
                    <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                      {new Date(w.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <strong>@{w.username}</strong>
                  <span>
                    {w.packageName} ({w.packageUid})
                  </span>
                  <div>
                    <strong style={{ color: 'var(--vx-gold)' }}>${Number(w.amountUsd).toFixed(2)}</strong>
                    {w.payoutMethod === 'GCash' && w.netPhp !== undefined && w.netPhp !== null && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                        Net ₱{Number(w.netPhp).toLocaleString()} (₱{w.feePhp || 6} fee)
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--vx-text-secondary)' }}>
                    <strong>{w.payoutMethod}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <span
                        style={{
                          fontFamily: 'ui-monospace, monospace',
                          color: 'var(--vx-text-muted)',
                          wordBreak: 'break-all',
                        }}
                      >
                        {w.payoutAccount}
                      </span>
                      {w.payoutAccount && (
                        <button
                          type="button"
                          className="vx-icon-action"
                          style={{ width: 24, height: 24, flexShrink: 0 }}
                          onClick={() => handleCopy(w.payoutAccount)}
                          title="Copy receiving account"
                          aria-label="Copy receiving account"
                        >
                          <Copy size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {st === 'pending_approval' ? (
                      <>
                        <button
                          type="button"
                          className="vx-btn-primary"
                          style={{ height: 32, width: 'auto', padding: '0 12px', fontSize: '0.75rem' }}
                          disabled={busyId === w.id}
                          onClick={() => handleApprove(w.id)}
                        >
                          <CheckCircle2 size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="vx-btn-ghost"
                          style={{ height: 32, padding: '0 10px', fontSize: '0.75rem', borderColor: 'rgba(248,113,113,0.4)', color: '#f87171' }}
                          disabled={busyId === w.id}
                          onClick={() => handleReject(w.id)}
                        >
                          <XCircle size={13} /> Reject
                        </button>
                      </>
                    ) : st === 'completed' ? (
                      <span style={{ color: 'var(--vx-success)', fontWeight: 700, fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={13} /> Approved (1000/1000)
                      </span>
                    ) : (
                      <span style={{ color: '#f87171', fontWeight: 700, fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={13} /> Rejected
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

