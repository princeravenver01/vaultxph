import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';

export default function AdminDepositApprovals() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('pending_approval'); // 'pending_approval' | 'active' | 'rejected' | 'all'
  const [receiptModal, setReceiptModal] = useState(null);
  const [toast, setToast] = useState('');
  const [busyUid, setBusyUid] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadDeposits = useCallback(async () => {
    try {
      const res = await fetch('/api/packages/admin/deposits?status=all');
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } catch (err) {
      console.error('Failed to load deposits:', err);
    }
  }, []);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits]);

  const counts = useMemo(() => {
    return {
      pending_approval: items.filter((i) => i.status === 'pending_approval').length,
      active: items.filter((i) => i.status === 'active' || i.status === 'completed').length,
      rejected: items.filter((i) => i.status === 'rejected').length,
      all: items.length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'active') return items.filter((i) => i.status === 'active' || i.status === 'completed');
    return items.filter((i) => i.status === filter);
  }, [items, filter]);

  const handleApprove = async (uid) => {
    setBusyUid(uid);
    try {
      const res = await fetch(`/api/packages/${uid}/approve`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Package approved.');
        await loadDeposits();
      }
    } finally {
      setBusyUid('');
    }
  };

  const handleReject = async (uid) => {
    const reason = window.prompt('Enter rejection reason (optional):', 'TXID not found on TRON');
    if (reason === null) return;
    setBusyUid(uid);
    try {
      const res = await fetch(`/api/packages/${uid}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Deposit rejected.');
        await loadDeposits();
      }
    } finally {
      setBusyUid('');
    }
  };

  const handleSimulateDay = async (uid) => {
    setBusyUid(uid);
    try {
      const res = await fetch(`/api/packages/${uid}/simulate-day`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || '+1 Day accrued.');
        await loadDeposits();
      }
    } finally {
      setBusyUid('');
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

      {/* Header */}
      <section className="vx-ov-hero">
        <div>
          <div className="vx-active-eyebrow">
            <ShieldCheck size={13} /> Crypto &amp; Payment Verification
          </div>
          <h1>
            Deposit <span>Approvals</span>
          </h1>
          <p>
            Verify USDT TRC20 transaction hashes and uploaded receipt photos. Approving starts Day
            1 and distributes one-time 4-level referral bonuses.
          </p>
        </div>

        <div className="vx-cat-pills" role="tablist" aria-label="Filter Deposits">
          <button
            type="button"
            className={`vx-cat-pill ${filter === 'pending_approval' ? 'is-active' : ''}`}
            onClick={() => setFilter('pending_approval')}
          >
            Pending ({counts.pending_approval})
          </button>
          <button
            type="button"
            className={`vx-cat-pill ${filter === 'active' ? 'is-active' : ''}`}
            onClick={() => setFilter('active')}
          >
            Approved ({counts.active})
          </button>
          <button
            type="button"
            className={`vx-cat-pill ${filter === 'rejected' ? 'is-active' : ''}`}
            onClick={() => setFilter('rejected')}
          >
            Rejected ({counts.rejected})
          </button>
          <button
            type="button"
            className={`vx-cat-pill ${filter === 'all' ? 'is-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({counts.all})
          </button>
        </div>
      </section>

      {/* Queue List */}
      <section className="vx-vault-ledger" aria-label="Deposit Queue">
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
            No deposits in this queue.
          </div>
        ) : (
          <div className="vx-ledger-table">
            <div className="vx-ledger-row is-header">
              <span>Member &amp; ID</span>
              <span>Package</span>
              <span>Channel &amp; TXID</span>
              <span>Receipt</span>
              <span>Status</span>
              <span>Actions</span>
            </div>

            {filteredItems.map((item) => (
              <div key={item.uid} className="vx-ledger-row">
                <div>
                  <strong style={{ color: 'var(--vx-text-primary)' }}>@{item.username}</strong>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    {item.uid}
                  </div>
                </div>

                <div>
                  <strong style={{ color: 'var(--vx-gold)' }}>
                    {item.packageName} (${Number(item.amountUsd).toLocaleString()})
                  </strong>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    {Number(item.startingRate).toFixed(2)}% → {Number(item.maxRate).toFixed(2)}%
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                    {item.paymentMethod === 'gcash_api' ? 'GCash API' : 'USDT TRC20'}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.71rem',
                      color: 'var(--vx-text-muted)',
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 140,
                      }}
                      title={item.paymentReference}
                    >
                      {item.paymentReference || 'N/A'}
                    </span>
                    {item.paymentReference && (
                      <button
                        type="button"
                        className="vx-icon-action"
                        style={{ width: 22, height: 22 }}
                        onClick={() => {
                          navigator.clipboard?.writeText(item.paymentReference);
                          showToast('TXID copied to clipboard.');
                        }}
                        title="Copy TXID"
                      >
                        <Copy size={11} />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  {item.receiptImage ? (
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{ height: 30, padding: '0 10px', fontSize: '0.73rem' }}
                      onClick={() => setReceiptModal(item)}
                    >
                      <ImageIcon size={13} /> View Receipt
                    </button>
                  ) : (
                    <span style={{ fontSize: '0.73rem', color: 'var(--vx-text-muted)' }}>
                      Auto / None
                    </span>
                  )}
                </div>

                <div>
                  {item.status === 'pending_approval' && (
                    <span className="vx-status-pending">
                      <Clock size={11} /> Pending
                    </span>
                  )}
                  {(item.status === 'active' || item.status === 'completed') && (
                    <span className="vx-live-pill">
                      <CheckCircle2 size={11} /> Approved
                    </span>
                  )}
                  {item.status === 'rejected' && (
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

                <div style={{ display: 'flex', gap: 6 }}>
                  {item.status === 'pending_approval' ? (
                    <>
                      <button
                        type="button"
                        className="vx-btn-primary"
                        style={{ height: 30, width: 'auto', padding: '0 10px', fontSize: '0.74rem' }}
                        disabled={busyUid === item.uid}
                        onClick={() => handleApprove(item.uid)}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="vx-btn-ghost"
                        style={{
                          height: 30,
                          padding: '0 10px',
                          fontSize: '0.74rem',
                          color: 'var(--vx-error)',
                        }}
                        disabled={busyUid === item.uid}
                        onClick={() => handleReject(item.uid)}
                      >
                        Reject
                      </button>
                    </>
                  ) : item.status === 'active' ? (
                    <button
                      type="button"
                      className="vx-btn-ghost"
                      style={{
                        height: 30,
                        padding: '0 10px',
                        fontSize: '0.74rem',
                        color: 'var(--vx-gold)',
                      }}
                      disabled={busyUid === item.uid}
                      onClick={() => handleSimulateDay(item.uid)}
                      title="Advance 24h cycle (Dev/Admin)"
                    >
                      +1 Day (Day {item.daysElapsed})
                    </button>
                  ) : (
                    <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>—</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Receipt Lightbox Modal */}
      {receiptModal && (
        <div className="vx-modal-backdrop" onClick={() => setReceiptModal(null)}>
          <div
            className="vx-modal-card"
            style={{ maxWidth: 520, gridTemplateColumns: '1fr', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vx-modal-head">
              <div>
                <div className="vx-active-eyebrow">Payment Receipt</div>
                <h3>
                  @{receiptModal.username} •{' '}
                  <span style={{ color: 'var(--vx-gold)' }}>
                    {receiptModal.packageName} (${receiptModal.amountUsd})
                  </span>
                </h3>
              </div>
              <button
                type="button"
                className="vx-icon-action"
                onClick={() => setReceiptModal(null)}
                aria-label="Close receipt"
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--vx-border-subtle)',
                background: '#070b12',
                display: 'grid',
                placeItems: 'center',
                maxHeight: 380,
              }}
            >
              <img
                src={receiptModal.receiptImage}
                alt="USDT Payment Receipt"
                style={{ maxWidth: '100%', maxHeight: 380, objectFit: 'contain' }}
              />
            </div>

            {receiptModal.status === 'pending_approval' && (
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="vx-btn-primary"
                  onClick={() => {
                    handleApprove(receiptModal.uid);
                    setReceiptModal(null);
                  }}
                >
                  Approve &amp; Start Day 1
                </button>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ color: 'var(--vx-error)' }}
                  onClick={() => {
                    handleReject(receiptModal.uid);
                    setReceiptModal(null);
                  }}
                >
                  Reject
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

