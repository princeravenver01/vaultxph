import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

const fmtPhp = (v) =>
  `₱${Number(v || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtUsd = (v) =>
  `$${Number(v || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function AdminJdpayAuditView() {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [hasAudited, setHasAudited] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [auditBaseline, setAuditBaseline] = useState(null);
  const [records, setRecords] = useState([]);
  const [selectedMap, setSelectedMap] = useState({});
  const [filter, setFilter] = useState('all');
  const [note, setNote] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const runAudit = async () => {
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch(`/api/packages/admin/jdpay-balance-audit?_t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Unable to run JDPay audit.');
      }
      const list = Array.isArray(data.records) ? data.records : [];
      const initialMap = {};
      for (const r of list) {
        initialMap[r.id] = Boolean(r.selected);
      }
      setWallet(data.wallet || null);
      setAuditBaseline(data.auditBaseline || null);
      setRecords(list);
      setSelectedMap(initialMap);
      setHasAudited(true);
      setStatusMsg(`Fetched ${list.length} VaultX JDPay record(s). Review and deselect any record before updating.`);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to run JDPay audit.');
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    if (filter === 'in') return records.filter((r) => r.direction === 'in');
    if (filter === 'out') return records.filter((r) => r.direction === 'out');
    if (filter === 'admin') return records.filter((r) => r.type === 'admin_deposit');
    if (filter === 'withdrawals') return records.filter((r) => r.type === 'member_withdrawal' || r.type === 'direct_payout');
    return records;
  }, [records, filter]);

  const totals = useMemo(() => {
    let totalInPhp = 0;
    let totalOutPhp = 0;
    let selectedCount = 0;
    for (const r of records) {
      if (!selectedMap[r.id]) continue;
      selectedCount += 1;
      if (r.direction === 'in') totalInPhp += Number(r.amountPhp || 0);
      else totalOutPhp += Number(r.amountPhp || 0);
    }
    const projectedBalancePhp = Math.max(0, Number((totalInPhp - totalOutPhp).toFixed(2)));
    return {
      totalInPhp: Number(totalInPhp.toFixed(2)),
      totalOutPhp: Number(totalOutPhp.toFixed(2)),
      projectedBalancePhp,
      selectedCount,
    };
  }, [records, selectedMap]);

  const toggleRecord = (id) => {
    setSelectedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setVisibleSelection = (val) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      for (const r of filteredRecords) {
        next[r.id] = val;
      }
      return next;
    });
  };

  const handleApplyBalance = async () => {
    if (!hasAudited) return;
    setApplying(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const includedRecordIds = records.filter((r) => selectedMap[r.id]).map((r) => r.id);
      const excludedRecordIds = records.filter((r) => !selectedMap[r.id]).map((r) => r.id);
      const res = await fetch('/api/packages/admin/jdpay-balance-audit/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'include',
        body: JSON.stringify({
          includedRecordIds,
          excludedRecordIds,
          appliedBalancePhp: totals.projectedBalancePhp,
          totalInPhp: totals.totalInPhp,
          totalOutPhp: totals.totalOutPhp,
          note: note.trim() || 'Master Admin JDPay Balance Audit',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Unable to update JDPay balance.');
      }
      setWallet(data.wallet || wallet);
      setAuditBaseline(data.auditBaseline || null);
      setStatusMsg(
        `VaultX JDPay Balance updated to ${fmtPhp(data.wallet?.referralsLeftPhp ?? totals.projectedBalancePhp)} (${includedRecordIds.length} included, ${excludedRecordIds.length} excluded).`
      );
    } catch (err) {
      setErrorMsg(err.message || 'Unable to update JDPay balance.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="vx-vault-ledger" aria-label="JDPay Balance Audit">
        <div className="vx-ledger-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
              <ShieldCheck size={13} /> Master Admin Reconciliation
            </div>
            <h2>VaultX JDPay Balance Audit</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--vx-text-muted)' }}>
              Fetch all VaultX deposits (including admin JDPay deposits) and withdrawals, deselect any
              record to adjust, then apply to update VaultX&apos;s remaining JDPay balance.
            </p>
          </div>
          <button
            type="button"
            className="vx-btn-primary"
            style={{ width: 'auto', padding: '0 18px', height: 40 }}
            disabled={loading}
            onClick={runAudit}
          >
            <RefreshCw size={15} className={loading ? 'vx-spin' : ''} />{' '}
            {loading ? 'Auditing VaultX Records...' : hasAudited ? 'Re-Run Audit' : 'Run VaultX JDPay Audit'}
          </button>
        </div>

        {statusMsg && (
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: 'var(--vx-success)',
              fontSize: '0.8rem',
            }}
          >
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#f87171',
              fontSize: '0.8rem',
            }}
          >
            {errorMsg}
          </div>
        )}

        {hasAudited && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: 12,
                marginTop: 14,
              }}
            >
              <div className="vx-ov-rank-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>Live JDPay Wallet</span>
                <strong style={{ fontSize: '1.05rem', color: 'var(--vx-text)' }}>
                  {fmtPhp(wallet?.balancePhp || 0)}
                </strong>
              </div>
              <div className="vx-ov-rank-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>Current VaultX JDPay Balance</span>
                <strong style={{ fontSize: '1.05rem', color: 'var(--vx-gold)' }}>
                  {fmtPhp(wallet?.referralsLeftPhp || 0)}
                </strong>
              </div>
              <div className="vx-ov-rank-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>Selected Inflows (+)</span>
                <strong style={{ fontSize: '1.05rem', color: 'var(--vx-success)' }}>
                  +{fmtPhp(totals.totalInPhp)}
                </strong>
              </div>
              <div className="vx-ov-rank-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>Selected Outflows (-)</span>
                <strong style={{ fontSize: '1.05rem', color: '#f87171' }}>
                  -{fmtPhp(totals.totalOutPhp)}
                </strong>
              </div>
              <div
                className="vx-ov-rank-row"
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 4,
                  borderColor: 'rgba(226, 193, 133, 0.5)',
                }}
              >
                <span style={{ fontSize: '0.72rem', color: 'var(--vx-gold)' }}>Projected New JDPay Balance</span>
                <strong style={{ fontSize: '1.15rem', color: 'var(--vx-gold)' }}>
                  {fmtPhp(totals.projectedBalancePhp)}
                </strong>
              </div>
            </div>

            {auditBaseline?.appliedAt && (
              <div style={{ marginTop: 10, fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
                Last applied audit: {fmtPhp(auditBaseline.appliedBalancePhp)} by @{auditBaseline.appliedBy} on{' '}
                {new Date(auditBaseline.appliedAt).toLocaleString()} ({auditBaseline.note})
              </div>
            )}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 16,
              }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `All (${records.length})` },
                  { id: 'in', label: `Inflows (${records.filter((r) => r.direction === 'in').length})` },
                  { id: 'out', label: `Outflows (${records.filter((r) => r.direction === 'out').length})` },
                  { id: 'admin', label: `Admin Deposits (${records.filter((r) => r.type === 'admin_deposit').length})` },
                  {
                    id: 'withdrawals',
                    label: `Withdrawals (${records.filter((r) => r.type === 'member_withdrawal' || r.type === 'direct_payout').length})`,
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={filter === t.id ? 'vx-btn-primary' : 'vx-btn-ghost'}
                    style={{ width: 'auto', padding: '0 12px', height: 32, fontSize: '0.75rem' }}
                    onClick={() => setFilter(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ width: 'auto', padding: '0 10px', height: 30, fontSize: '0.72rem' }}
                  onClick={() => setVisibleSelection(true)}
                >
                  Select Visible
                </button>
                <button
                  type="button"
                  className="vx-btn-ghost"
                  style={{ width: 'auto', padding: '0 10px', height: 30, fontSize: '0.72rem' }}
                  onClick={() => setVisibleSelection(false)}
                >
                  Deselect Visible
                </button>
              </div>
            </div>

            <div style={{ overflowX: 'auto', marginTop: 12 }}>
              <table className="vx-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ width: 42, textAlign: 'center' }}>Include</th>
                    <th>Type</th>
                    <th>Description / Reference</th>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Amount (PHP)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--vx-text-muted)' }}>
                        No records in this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((r) => {
                      const checked = Boolean(selectedMap[r.id]);
                      return (
                        <tr
                          key={r.id}
                          style={{
                            opacity: checked ? 1 : 0.45,
                            cursor: 'pointer',
                          }}
                          onClick={() => toggleRecord(r.id)}
                        >
                          <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRecord(r.id)}
                              aria-label={`Include ${r.id}`}
                            />
                          </td>
                          <td>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: '0.74rem',
                                fontWeight: 600,
                                color: r.direction === 'in' ? 'var(--vx-success)' : '#f87171',
                              }}
                            >
                              {r.direction === 'in' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                              {r.direction === 'in' ? 'INFLOW' : 'OUTFLOW'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{r.label}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)' }}>
                              {r.reference} • {r.actor} ({fmtUsd(r.amountUsd)})
                            </div>
                          </td>
                          <td style={{ fontSize: '0.76rem', color: 'var(--vx-text-muted)', whiteSpace: 'nowrap' }}>
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color: r.direction === 'in' ? 'var(--vx-success)' : '#f87171',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {r.direction === 'in' ? '+' : '-'}
                            {fmtPhp(r.amountPhp)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 16,
                paddingTop: 14,
                borderTop: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <input
                type="text"
                className="vx-input no-icon"
                style={{ flex: '1 1 260px', height: 38, fontSize: '0.8rem' }}
                placeholder="Optional audit note (e.g. Adjusted after double payout reconciliation)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button
                type="button"
                className="vx-btn-primary"
                style={{ width: 'auto', padding: '0 20px', height: 40 }}
                disabled={applying}
                onClick={handleApplyBalance}
              >
                <CheckCircle2 size={15} />{' '}
                {applying
                  ? 'Updating JDPay Balance...'
                  : `Update VaultX JDPay Balance to ${fmtPhp(totals.projectedBalancePhp)}`}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
