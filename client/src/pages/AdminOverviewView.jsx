import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Crown,
  DollarSign,
  FileText,
  Layers,
  Plus,
  Printer,
  Shield,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';

export default function AdminOverviewView({ role = 'admin', adminUsername = 'admin', onNavigateTab }) {
  const [ecosystem, setEcosystem] = useState({
    metrics: {
      totalMembers: 0,
      activeMembersCount: 0,
      activePackagesCount: 0,
      completedPackagesCount: 0,
      pendingDepositsCount: 0,
      pendingDepositsUsd: 0,
      pendingWithdrawalsCount: 0,
      pendingWithdrawalsUsd: 0,
      paidWithdrawalsUsd: 0,
      totalVolumeUsd: 0,
      totalRewardsUsd: 0,
      totalGrossUsd: 0,
      totalReferralsUsd: 0,
      totalReferralAllocationUsd: 0,
      totalReferralsDistributedUsd: 0,
      totalNetUsd: 0,
      totalMemberInterestUsd: 0,
      unpaidActiveProfitsUsd: 0,
      totalAdminProfitDepositedUsd: 0,
      netPayablesPositionUsd: 0,
      outstandingWithdrawableUsd: 0,
    },
    adminProfitDeposits: [],
    pendingTreasuryJdpayOrders: [],
    topEarners: [],
    topRanks: [],
  });

  const [profitAmount, setProfitAmount] = useState('');
  const [profitNote, setProfitNote] = useState('');
  const [submittingProfit, setSubmittingProfit] = useState(false);
  const [syncOrderId, setSyncOrderId] = useState('');
  const [syncingOrder, setSyncingOrder] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3600);
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch(`/api/referrals/ecosystem?_t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setEcosystem((prev) => ({
          ...prev,
          ...data,
          metrics: { ...prev.metrics, ...(data.metrics || {}) },
        }));
      }
    } catch (err) {
      console.error('Failed to load ecosystem overview:', err);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const timer = setInterval(loadOverview, 12000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  const handleVerifyTreasuryOrder = async (orderIdToVerify) => {
    const cleanId = String(orderIdToVerify || syncOrderId || '').trim();
    if (!cleanId) {
      setSyncFeedback('Enter a JDPay Order ID (e.g. TRES-...) to verify.');
      showToast('Enter a JDPay Order ID (e.g. TRES-...) to verify.');
      return;
    }
    setSyncingOrder(true);
    setSyncFeedback('Checking JDPay live status...');
    try {
      const res = await fetch('/api/packages/admin/treasury-jdpay-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'include',
        body: JSON.stringify({ outTradeNo: cleanId }),
      });
      const data = await res.json();
      if (data.verified) {
        if (data.overview) {
          setEcosystem((prev) => ({
            ...prev,
            ...data.overview,
            metrics: { ...prev.metrics, ...(data.overview.metrics || {}) },
          }));
        } else {
          loadOverview();
        }
        setSyncOrderId('');
        const msg = data.alreadyCredited
          ? `Order ${cleanId} is already reflected in Treasury Profit Deposits.`
          : `JDPay deposit ${cleanId} (+$${Number(data.item?.amountUsd || 0).toFixed(2)}) verified and reflected!`;
        setSyncFeedback(msg);
        showToast(msg);
      } else {
        const msg = data.message || `Order ${cleanId} status: ${data.status || 'pending'}`;
        setSyncFeedback(msg);
        showToast(msg);
      }
    } catch (err) {
      const msg = err.message || 'Unable to verify JDPay order.';
      setSyncFeedback(msg);
      showToast(msg);
    } finally {
      setSyncingOrder(false);
    }
  };

  const handleDepositProfit = async (e) => {
    e.preventDefault();
    const amt = Number(profitAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid profit amount greater than 0.');
      return;
    }
    setSubmittingProfit(true);
    try {
      const res = await fetch('/api/packages/admin/deposit-profit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountUsd: amt,
          note: profitNote.trim() || 'Generated investment profit deposit',
          adminUsername,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.message || 'Unable to deposit profit.');
        return;
      }
      if (data.overview) {
        setEcosystem((prev) => ({
          ...prev,
          ...data.overview,
          metrics: { ...prev.metrics, ...(data.overview.metrics || {}) },
        }));
      }
      setProfitAmount('');
      setProfitNote('');
      showToast(data.message || 'Profit deposited to treasury.');
    } catch {
      showToast('Network error while depositing profit.');
    } finally {
      setSubmittingProfit(false);
    }
  };

  const m = ecosystem.metrics;
  const isPayablesPositive = Number(m.netPayablesPositionUsd || 0) >= 0;

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportPreset, setReportPreset] = useState('today');
  const [reportStart, setReportStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportEnd, setReportEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [excludedDepositUids, setExcludedDepositUids] = useState(() => new Set());
  const [excludedWithdrawalIds, setExcludedWithdrawalIds] = useState(() => new Set());

  const loadSalesReport = useCallback(async (preset, startDate, endDate) => {
    setReportLoading(true);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === 'custom') {
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
      }
      const res = await fetch(`/api/packages/admin/sales-report?${params.toString()}`);
      if (res.ok) {
        setReportData(await res.json());
        setExcludedDepositUids(new Set());
        setExcludedWithdrawalIds(new Set());
      }
    } catch (err) {
      console.error('Failed to load sales report:', err);
    } finally {
      setReportLoading(false);
    }
  }, []);

  useEffect(() => {
    if (reportModalOpen) {
      loadSalesReport(reportPreset, reportStart, reportEnd);
    }
  }, [reportModalOpen, reportPreset, reportStart, reportEnd, loadSalesReport]);

  const isSuperAdmin = role === 'super_admin';
  const filteredDeposits = useMemo(() => {
    const all = reportData?.approvedDeposits || [];
    if (!isSuperAdmin) return all;
    return all.filter((d) => !excludedDepositUids.has(d.uid));
  }, [reportData, isSuperAdmin, excludedDepositUids]);

  const filteredWithdrawals = useMemo(() => {
    const all = reportData?.withdrawals || [];
    if (!isSuperAdmin) return all;
    return all.filter((w) => !excludedWithdrawalIds.has(w.id));
  }, [reportData, isSuperAdmin, excludedWithdrawalIds]);

  const effectiveSummary = useMemo(() => {
    const base = reportData?.summary || {};
    if (!isSuperAdmin || (excludedDepositUids.size === 0 && excludedWithdrawalIds.size === 0)) {
      return base;
    }
    const paidDeps = filteredDeposits.filter((d) => !d.isFreeAccount);
    const freeDeps = filteredDeposits.filter((d) => d.isFreeAccount);
    const totalGrossSalesUsd = Number(
      filteredDeposits.reduce((sum, d) => sum + Number(d.amountUsd || 0), 0).toFixed(2)
    );
    const paidGrossSalesUsd = Number(
      paidDeps.reduce((sum, d) => sum + Number(d.amountUsd || 0), 0).toFixed(2)
    );
    const freeGrossSalesUsd = Number(
      freeDeps.reduce((sum, d) => sum + Number(d.amountUsd || 0), 0).toFixed(2)
    );
    const netSalesAfterReferralsUsd = Number((totalGrossSalesUsd * 0.81).toFixed(2));
    const developerFee5PctUsd = Number((totalGrossSalesUsd * 0.05).toFixed(2));
    const paidWithdrawalsUsd = Number(
      filteredWithdrawals
        .filter((w) => w.status === 'completed')
        .reduce((sum, w) => sum + Number(w.amountUsd || 0), 0)
        .toFixed(2)
    );
    const totalWithdrawalAdminFeeUsd = Number(
      filteredWithdrawals.reduce((sum, w) => sum + Number(w.feeUsd || 0), 0).toFixed(2)
    );
    const totalWithdrawalFixedFeePhp = Number(
      filteredWithdrawals.reduce((sum, w) => sum + Number(w.feePhp || 0), 0).toFixed(2)
    );
    const totalWithdrawalNetPhp = Number(
      filteredWithdrawals.reduce((sum, w) => sum + Number(w.netPhp || 0), 0).toFixed(2)
    );
    return {
      ...base,
      totalGrossSalesUsd,
      paidGrossSalesUsd,
      freeGrossSalesUsd,
      paidDepositsCount: paidDeps.length,
      freeDepositsCount: freeDeps.length,
      approvedDepositsCount: filteredDeposits.length,
      netSalesAfterReferralsUsd,
      developerFee5PctUsd,
      paidWithdrawalsUsd,
      withdrawalsCount: filteredWithdrawals.length,
      totalWithdrawalAdminFeeUsd,
      totalWithdrawalFixedFeePhp,
      totalWithdrawalNetPhp,
    };
  }, [reportData, isSuperAdmin, excludedDepositUids, excludedWithdrawalIds, filteredDeposits, filteredWithdrawals]);

  const handlePrintSalesPdf = () => {
    if (!reportData) return;
    const esc = (v) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const fmtUsd = (n) =>
      `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString() : '—');
    const s = effectiveSummary || {};

    const depositRows = filteredDeposits
      .map((d) => {
        const devFeeUsd = Number((Number(d.amountUsd || 0) * 0.05).toFixed(2));
        const acctBadge = d.isFreeAccount
          ? '<span class="badge err">FREE / NOT PAID</span>'
          : '<span class="badge ok">PAID</span>';
        const refHtml = d.referrerUsername
          ? `<strong>${esc(d.referrerFullName || d.referrerUsername)}</strong><div class="muted">@${esc(d.referrerUsername)} • ${
              d.referrerIsFree
                ? '<span class="badge err">FREE</span>'
                : '<span class="badge ok">PAID</span>'
            }</div>`
          : '<span class="muted">Direct / None</span>';
        return `
        <tr>
          <td><strong>${esc(d.uid)}</strong><div class="muted">@${esc(d.username)}</div><div style="margin-top:3px;">${acctBadge}</div></td>
          <td>${esc(d.packageName)}</td>
          <td>${refHtml}</td>
          <td class="num gold">${fmtUsd(d.amountUsd)}</td>
          <td class="num" style="color:#b68a3d;">${fmtUsd(devFeeUsd)}</td>
          <td>${esc(String(d.paymentMethod || '').toUpperCase())}<div class="muted">${esc(d.paymentReference)}</div></td>
          <td>${d.totalDuePhp != null ? `₱${Number(d.totalDuePhp).toLocaleString()}<div class="muted">@ ₱${Number(d.lockedRatePhp || 0).toFixed(2)}</div>` : '—'}</td>
          <td><span class="badge ok">${esc(d.status)}</span><div class="muted">${fmtDate(d.activatedAt)}</div></td>
        </tr>`;
      })
      .join('');

    const withdrawalRows = filteredWithdrawals
      .map((w) => {
        const acctBadge = w.isFreeAccount
          ? '<span class="badge err">FREE / NOT PAID</span>'
          : '<span class="badge ok">PAID</span>';
        return `
        <tr>
          <td><strong>${esc(w.id)}</strong><div class="muted">@${esc(w.username)}</div><div style="margin-top:3px;">${acctBadge}</div></td>
          <td>${esc(w.packageName)}<div class="muted">${esc(w.packageUid)}</div></td>
          <td class="num">${fmtUsd(w.amountUsd)}<div class="muted">−${Number(w.feePct || 5)}% (${fmtUsd(w.feeUsd)}) − ₱${Number(w.feePhp || 50)}</div></td>
          <td>${esc(w.payoutMethod)}<div class="muted">${esc(w.payoutAccount)}</div></td>
          <td>${w.netPhp != null ? `<strong>₱${Number(w.netPhp).toLocaleString()}</strong><div class="muted">${w.netUsd != null ? `${fmtUsd(w.netUsd)} net` : ''}</div>` : '—'}</td>
          <td><span class="badge ${w.status === 'rejected' ? 'err' : w.status === 'pending_approval' ? 'warn' : 'ok'}">${esc(w.status)}</span><div class="muted">${fmtDate(w.createdAt)}</div></td>
        </tr>`;
      })
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>VaultX PH Sales Report - ${esc(reportData.rangeLabel)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #f8fafc; }
    .toolbar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 16px; }
    .btn { background: #0f172a; color: #e2c185; border: none; padding: 9px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .sheet { max-width: 960px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 28px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08); }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2c185; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
    .brand span { color: #b68a3d; }
    .meta { text-align: right; font-size: 12px; color: #475569; line-height: 1.5; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
    .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 19px; font-weight: 800; color: #0f172a; margin-top: 4px; }
    .kpi-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #0f172a; margin: 22px 0 10px; border-left: 4px solid #e2c185; padding-left: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; background: #0f172a; color: #f8fafc; padding: 9px 10px; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .num { font-weight: 700; white-space: nowrap; }
    .gold { color: #9a6e22; }
    .muted { font-size: 10.5px; color: #64748b; margin-top: 2px; word-break: break-all; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .badge.ok { background: #dcfce7; color: #166534; }
    .badge.warn { background: #fef3c7; color: #92400e; }
    .badge.err { background: #fee2e2; color: #991b1b; }
    .empty { padding: 16px; text-align: center; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 8px; font-size: 12px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">VAULTX <span>PH</span> — Sales &amp; Treasury Report</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">Period: <strong>${esc(reportData.rangeLabel)}</strong></div>
      </div>
      <div class="meta">
        Generated: ${esc(fmtDate(reportData.generatedAt))}<br/>
        Prepared by: @${esc(adminUsername)}
      </div>
    </div>

    <div class="kpis">
      <div class="kpi">
        <div class="kpi-label">Gross Sales (Deposits)</div>
        <div class="kpi-val">${fmtUsd(s.totalGrossSalesUsd)}</div>
        <div class="kpi-sub">Paid: ${fmtUsd(s.paidGrossSalesUsd)} (${s.paidDepositsCount || 0}) • Free: ${fmtUsd(s.freeGrossSalesUsd)} (${s.freeDepositsCount || 0})</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Net After 19% Referrals</div>
        <div class="kpi-val">${fmtUsd(s.netSalesAfterReferralsUsd)}</div>
        <div class="kpi-sub">Distributed: ${fmtUsd(s.totalReferralsDistributedUsd)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Withdrawals (−5% &amp; −₱50)</div>
        <div class="kpi-val">${fmtUsd(s.paidWithdrawalsUsd)}</div>
        <div class="kpi-sub">Fees: −${fmtUsd(s.totalWithdrawalAdminFeeUsd)} − ₱${Number(s.totalWithdrawalFixedFeePhp || 0).toLocaleString()} • Net: ₱${Number(s.totalWithdrawalNetPhp || 0).toLocaleString()}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Developer 5% Fee</div>
        <div class="kpi-val">${fmtUsd(s.developerFee5PctUsd)}</div>
        <div class="kpi-sub">Treasury Profit: ${fmtUsd(s.adminProfitDepositsUsd)}</div>
      </div>
    </div>

    <h2>Approved Deposits &amp; Transaction Details (${filteredDeposits.length})</h2>
    ${
      filteredDeposits.length === 0
        ? '<div class="empty">No approved deposits in this date range.</div>'
        : `<table><thead><tr><th>Package / Member</th><th>Tier</th><th>Referrer</th><th>Amount</th><th>5% Dev Fee</th><th>Channel &amp; Reference</th><th>PHP Basis</th><th>Status &amp; Date</th></tr></thead><tbody>${depositRows}</tbody><tfoot><tr style="background:#f1f5f9;font-weight:800;"><td colspan="3">Total (${filteredDeposits.length} deposits)</td><td class="num gold">${fmtUsd(s.totalGrossSalesUsd)}</td><td class="num" style="color:#9a6e22;">${fmtUsd(s.developerFee5PctUsd)}</td><td colspan="3"></td></tr></tfoot></table>`
    }

    <h2>Withdrawals &amp; Payout Details (${filteredWithdrawals.length})</h2>
    ${
      filteredWithdrawals.length === 0
        ? '<div class="empty">No withdrawals recorded in this date range.</div>'
        : `<table><thead><tr><th>ID / Member</th><th>Source</th><th>Amount</th><th>Channel &amp; Account</th><th>PHP Payout</th><th>Status &amp; Date</th></tr></thead><tbody>${withdrawalRows}</tbody></table>`
    }
  </div>
  <script>setTimeout(() => { window.print(); }, 350);</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1024,height=780');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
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
            {role === 'super_admin' ? <Crown size={13} /> : <Shield size={13} />} VaultX Operations
            Console
          </div>
          <h1>
            Operations <span>Overview</span>
          </h1>
          <p>
            Real-time treasury accounting, member payables coverage, referral deductions, package
            volume, and governance queues.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="vx-btn-ghost"
            style={{ height: 36, fontSize: '0.78rem', borderColor: 'rgba(226, 193, 133, 0.4)', color: 'var(--vx-gold)' }}
            onClick={() => setReportModalOpen(true)}
          >
            <FileText size={14} /> Sales Report PDF
          </button>
          {onNavigateTab && (
            <>
              <button
                type="button"
                className="vx-btn-ghost"
                style={{ height: 36, fontSize: '0.78rem' }}
                onClick={() => onNavigateTab('approvals')}
              >
                Pending Deposits ({m.pendingDepositsCount})
              </button>
              <button
                type="button"
                className="vx-btn-primary"
                style={{ width: 'auto', padding: '0 14px', height: 36, fontSize: '0.78rem' }}
                onClick={() => onNavigateTab('payouts')}
              >
                Pending Withdrawals ({m.pendingWithdrawalsCount})
              </button>
            </>
          )}
        </div>
      </section>

      {/* Top Financial Accounting KPIs */}
      <section className="vx-ov-kpis" aria-label="Treasury Financials">
        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub">Total Gross (Money In)</div>
          <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-gold)' }}>
            ${Number(m.totalGrossUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            Approved package deposits ({m.activePackagesCount + m.completedPackagesCount} packages)
          </div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub">Total Net (After 19% Referrals)</div>
          <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-blue)' }}>
            ${Number(m.totalNetUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            − ${Number(m.totalReferralsUsd || 0).toFixed(2)} (10%+5%+3%+1% • ${Number(m.totalReferralsDistributedUsd || 0).toFixed(2)} paid)
          </div>
        </article>

        <article
          className="vx-ov-kpi"
          style={{
            borderColor: isPayablesPositive
              ? 'rgba(52, 211, 153, 0.35)'
              : 'rgba(248, 113, 113, 0.4)',
          }}
        >
          <div className="vx-ov-kpi-sub">Total Payables Balance</div>
          <div
            className="vx-ov-kpi-val"
            style={{ color: isPayablesPositive ? 'var(--vx-success)' : '#f87171' }}
          >
            {isPayablesPositive ? '+' : '-'}$
            {Math.abs(Number(m.netPayablesPositionUsd || 0)).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            {isPayablesPositive ? 'Surplus' : 'Deficit'} vs ${Number(m.unpaidActiveProfitsUsd ?? m.outstandingWithdrawableUsd ?? 0).toFixed(2)} unpaid active package profits
          </div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub">Admin Deposited Profit</div>
          <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-success)' }}>
            ${Number(m.totalAdminProfitDepositedUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            Generated investment funds injected
          </div>
        </article>
      </section>

      {/* Secondary Operational Metrics */}
      <section className="vx-ov-eco-grid" aria-label="Operational Metrics">
        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Users size={13} /> Members
          </div>
          <div className="vx-ov-kpi-val">{m.totalMembers}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            {m.activeMembersCount} verified active
          </div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Layers size={13} /> Packages
          </div>
          <div className="vx-ov-kpi-val">{m.activePackagesCount}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            {m.completedPackagesCount} completed • {m.pendingDepositsCount} pending (${Number(m.pendingDepositsUsd || 0).toLocaleString()})
          </div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <TrendingUp size={13} /> Unpaid Active Profits
          </div>
          <div className="vx-ov-kpi-val" style={{ color: 'var(--vx-gold)' }}>
            ${Number(m.unpaidActiveProfitsUsd ?? m.outstandingWithdrawableUsd ?? 0).toFixed(2)}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            Not yet withdrawn • ${Number(m.totalMemberInterestUsd || 0).toFixed(2)} lifetime accrued
          </div>
        </article>

        <article className="vx-ov-kpi">
          <div className="vx-ov-kpi-sub" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Wallet size={13} /> Withdrawals
          </div>
          <div className="vx-ov-kpi-val">${Number(m.paidWithdrawalsUsd || 0).toFixed(2)}</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--vx-text-muted)', marginTop: 4 }}>
            Paid • ${Number(m.pendingWithdrawalsUsd || 0).toFixed(2)} pending ({m.pendingWithdrawalsCount})
          </div>
        </article>
      </section>

      {/* Deposit Generated Investment Profit + History */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <section className="vx-vault-ledger" aria-label="Deposit Generated Profit">
          <div className="vx-ledger-head">
            <div>
              <div className="vx-active-eyebrow" style={{ marginBottom: 4 }}>
                <DollarSign size={13} /> Treasury Rebalance
              </div>
              <h2>Deposit Generated Profit</h2>
            </div>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '0.78rem', color: 'var(--vx-text-muted)' }}>
            Deposit profits generated from member investments to keep the payables balance positive
            when 24h member interest accrues.
          </p>

          <form onSubmit={handleDepositProfit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="vx-grid-2">
              <div className="vx-field">
                <label className="vx-label" htmlFor="profitAmt">
                  Profit Amount (USD)
                </label>
                <input
                  id="profitAmt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="vx-input no-icon"
                  placeholder="e.g. 500.00"
                  value={profitAmount}
                  onChange={(e) => setProfitAmount(e.target.value)}
                  required
                />
              </div>
              <div className="vx-field">
                <label className="vx-label" htmlFor="profitNote">
                  Note / Source
                </label>
                <input
                  id="profitNote"
                  type="text"
                  className="vx-input no-icon"
                  placeholder="e.g. Daily AI trading yield"
                  value={profitNote}
                  onChange={(e) => setProfitNote(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="submit"
                className="vx-btn-primary"
                style={{ width: 'auto', padding: '0 18px', height: 38 }}
                disabled={submittingProfit}
              >
                <Plus size={15} /> {submittingProfit ? 'Depositing...' : 'Deposit Profit to Treasury'}
              </button>
              <button
                type="button"
                className="vx-btn-ghost"
                style={{
                  width: 'auto',
                  padding: '0 16px',
                  height: 38,
                  borderColor: 'rgba(226, 193, 133, 0.45)',
                  color: 'var(--vx-gold)',
                }}
                disabled={submittingProfit}
                onClick={async () => {
                  const amt = Number(profitAmount);
                  if (!Number.isFinite(amt) || amt <= 0) {
                    alert('Please enter a valid Profit Amount (USD) first.');
                    return;
                  }
                  try {
                    const res = await fetch('/api/packages/admin/treasury-jdpay-deposit', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({ amountUsd: amt, note: profitNote }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      alert(data.message || 'Unable to create JDPay deposit.');
                      return;
                    }
                    const win = window.open(data.payUrl, '_blank', 'noopener,noreferrer');
                    if (!win) {
                      window.location.href = data.payUrl;
                    }
                    const timer = setInterval(async () => {
                      try {
                        const vRes = await fetch('/api/packages/admin/treasury-jdpay-verify', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          cache: 'no-store',
                          credentials: 'include',
                          body: JSON.stringify({ outTradeNo: data.outTradeNo }),
                        });
                        const vData = await vRes.json();
                        if (vData.verified) {
                          clearInterval(timer);
                          setProfitAmount('');
                          setProfitNote('');
                          if (vData.overview) {
                            setEcosystem((prev) => ({
                              ...prev,
                              ...vData.overview,
                              metrics: { ...prev.metrics, ...(vData.overview.metrics || {}) },
                            }));
                          } else if (typeof loadOverview === 'function') {
                            loadOverview();
                          }
                          showToast(`JDPay Treasury Deposit of $${amt.toFixed(2)} confirmed!`);
                        } else if (vData.reason === 'cancelled') {
                          clearInterval(timer);
                          showToast('JDPay Treasury Deposit was cancelled.');
                        }
                      } catch {
                        // keep polling
                      }
                    }, 4000);
                    loadOverview();
                  } catch (err) {
                    alert(err.message || 'Unable to start JDPay deposit.');
                  }
                }}
              >
                Deposit via JDPay (+2% Fee)
              </button>
            </div>
          </form>
        </section>

        <section className="vx-vault-ledger" aria-label="Recent Profit Deposits">
          <div className="vx-ledger-head">
            <h2>Recent Treasury Profit Deposits</h2>
          </div>
          {(ecosystem.pendingTreasuryJdpayOrders || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {ecosystem.pendingTreasuryJdpayOrders.map((p) => (
                <div
                  key={p.outTradeNo}
                  className="vx-ov-rank-row"
                  style={{ borderColor: 'rgba(226, 193, 133, 0.35)' }}
                >
                  <div>
                    <strong style={{ color: 'var(--vx-gold)' }}>
                      Pending JDPay +${Number(p.amountUsd).toFixed(2)}
                    </strong>
                    <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                      {p.outTradeNo} • ₱{Number(p.chargePhp || 0).toFixed(2)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ width: 'auto', padding: '4px 10px', height: 28, fontSize: '0.72rem' }}
                    disabled={syncingOrder}
                    onClick={() => handleVerifyTreasuryOrder(p.outTradeNo)}
                  >
                    Verify
                  </button>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginBottom: syncFeedback ? 6 : 12 }}>
            <input
              type="text"
              className="vx-input no-icon"
              style={{ height: 34, fontSize: '0.76rem' }}
              placeholder="Sync old JDPay Order ID (e.g. TRES-...)"
              value={syncOrderId}
              onChange={(e) => setSyncOrderId(e.target.value)}
            />
            <button
              type="button"
              className="vx-btn-ghost"
              style={{ width: 'auto', padding: '0 12px', height: 34, fontSize: '0.74rem', whiteSpace: 'nowrap' }}
              disabled={syncingOrder || !syncOrderId.trim()}
              onClick={() => handleVerifyTreasuryOrder(syncOrderId)}
            >
              {syncingOrder ? 'Syncing...' : 'Verify & Sync'}
            </button>
          </div>
          {syncFeedback && (
            <div style={{ fontSize: '0.74rem', color: 'var(--vx-gold)', marginBottom: 10 }}>
              {syncFeedback}
            </div>
          )}
          {(ecosystem.adminProfitDeposits || []).length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--vx-text-muted)' }}>
              No admin profit deposits recorded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ecosystem.adminProfitDeposits.map((d) => (
                <div key={d.id} className="vx-ov-rank-row">
                  <div>
                    <strong style={{ color: 'var(--vx-success)' }}>
                      +${Number(d.amountUsd).toFixed(2)}
                    </strong>
                    <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                      {d.note} • by @{d.adminUsername}
                    </div>
                  </div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    {new Date(d.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Top Earners & Top Ranks */}
      <section className="vx-ov-tri-grid" aria-label="Leaderboards">
        <article className="vx-vault-ledger">
          <div className="vx-ledger-head">
            <h2>
              <ArrowUpRight size={15} style={{ color: 'var(--vx-gold)', verticalAlign: 'middle' }} />{' '}
              Top Earners
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(ecosystem.topEarners || []).map((u, idx) => (
              <div key={u.username} className="vx-ov-rank-row">
                <span>
                  #{idx + 1} <strong>@{u.username}</strong>
                </span>
                <strong style={{ color: 'var(--vx-gold)' }}>${Number(u.earnedUsd).toFixed(2)}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="vx-vault-ledger">
          <div className="vx-ledger-head">
            <h2>
              <Award size={15} style={{ color: 'var(--vx-blue)', verticalAlign: 'middle' }} /> Top
              Leadership Ranks
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(ecosystem.topRanks || []).map((r, idx) => (
              <div key={r.username} className="vx-ov-rank-row">
                <div>
                  #{idx + 1} <strong>@{r.username}</strong>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>{r.rankName}</div>
                </div>
                <strong style={{ color: 'var(--vx-blue)' }}>
                  ${Number(r.gsvUsd).toLocaleString()} GSV
                </strong>
              </div>
            ))}
          </div>
        </article>

        <article className="vx-vault-ledger">
          <div className="vx-ledger-head">
            <h2>
              <ArrowDownRight size={15} style={{ color: 'var(--vx-success)', verticalAlign: 'middle' }} />{' '}
              Referral Summary
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="vx-ov-rank-row">
              <span>19% Referral Reserve (10/5/3/1%)</span>
              <strong style={{ color: 'var(--vx-gold)' }}>${Number(m.totalReferralAllocationUsd || m.totalReferralsUsd || 0).toFixed(2)}</strong>
            </div>
            <div className="vx-ov-rank-row">
              <span>Distributed to L1–L4 Uplines</span>
              <strong>${Number(m.totalReferralsDistributedUsd || 0).toFixed(2)}</strong>
            </div>
            <div className="vx-ov-rank-row">
              <span>Total Combined Rewards</span>
              <strong style={{ color: 'var(--vx-success)' }}>${Number(m.totalRewardsUsd || 0).toFixed(2)}</strong>
            </div>
            <div className="vx-ov-rank-row">
              <span>Withdrawable User Profit</span>
              <strong>${Number(m.outstandingWithdrawableUsd || 0).toFixed(2)}</strong>
            </div>
          </div>
        </article>
      </section>

      {/* Detailed Sales Report PDF Modal */}
      {reportModalOpen && (
        <div
          className="vx-modal-backdrop"
          onClick={() => setReportModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Sales Report PDF Generator"
        >
          <div
            className="vx-modal-card"
            style={{ maxWidth: 680, gridTemplateColumns: '1fr', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vx-modal-head" style={{ marginBottom: 14 }}>
              <div>
                <div className="vx-active-eyebrow" style={{ marginBottom: 3 }}>
                  <FileText size={13} /> Treasury &amp; Transaction Export
                </div>
                <h3>
                  Detailed <span>Sales Report PDF</span>
                </h3>
              </div>
              <button
                type="button"
                className="vx-icon-action"
                onClick={() => setReportModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="vx-cat-pills" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
              {[
                { id: 'today', label: 'Today' },
                { id: '7d', label: 'Last 7 Days' },
                { id: '30d', label: 'Last 30 Days' },
                { id: 'all', label: 'All Time' },
                { id: 'custom', label: 'Custom Date / Range' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`vx-cat-pill ${reportPreset === p.id ? 'is-active' : ''}`}
                  onClick={() => setReportPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {reportPreset === 'custom' && (
              <div className="vx-grid-2" style={{ marginBottom: 14 }}>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="repStart">Start Date</label>
                  <input
                    id="repStart"
                    type="date"
                    className="vx-input no-icon"
                    value={reportStart}
                    onChange={(e) => setReportStart(e.target.value)}
                  />
                </div>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="repEnd">End Date</label>
                  <input
                    id="repEnd"
                    type="date"
                    className="vx-input no-icon"
                    value={reportEnd}
                    onChange={(e) => setReportEnd(e.target.value)}
                  />
                </div>
              </div>
            )}

            {reportLoading || !reportData ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--vx-text-muted)', fontSize: '0.84rem' }}>
                Loading sales report data...
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: 10,
                    marginBottom: 16,
                  }}
                >
                  <div className="vx-ov-kpi" style={{ padding: 12 }}>
                    <div className="vx-ov-kpi-sub">Gross Sales</div>
                    <div className="vx-ov-kpi-val" style={{ fontSize: '1.1rem', color: 'var(--vx-gold)' }}>
                      ${Number(effectiveSummary.totalGrossSalesUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                      {effectiveSummary.approvedDepositsCount || 0} approved deposits
                    </div>
                  </div>
                  <div className="vx-ov-kpi" style={{ padding: 12 }}>
                    <div className="vx-ov-kpi-sub">Net After 19% Ref</div>
                    <div className="vx-ov-kpi-val" style={{ fontSize: '1.1rem', color: 'var(--vx-blue)' }}>
                      ${Number(effectiveSummary.netSalesAfterReferralsUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="vx-ov-kpi" style={{ padding: 12 }}>
                    <div className="vx-ov-kpi-sub">Paid Withdrawals</div>
                    <div className="vx-ov-kpi-val" style={{ fontSize: '1.1rem', color: 'var(--vx-success)' }}>
                      ${Number(effectiveSummary.paidWithdrawalsUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                      {effectiveSummary.withdrawalsCount || 0} requests
                    </div>
                  </div>
                  <div className="vx-ov-kpi" style={{ padding: 12 }}>
                    <div className="vx-ov-kpi-sub">5% Developer Fee</div>
                    <div className="vx-ov-kpi-val" style={{ fontSize: '1.1rem' }}>
                      ${Number(effectiveSummary.developerFee5PctUsd || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '0.76rem', color: 'var(--vx-text-muted)', marginBottom: 14 }}>
                  Includes <strong>{filteredDeposits.length}</strong> approved deposit
                  transactions and <strong>{filteredWithdrawals.length}</strong> withdrawal
                  records for <strong>{reportData.rangeLabel}</strong>.
                </div>

                {isSuperAdmin && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 12,
                      marginBottom: 14,
                    }}
                  >
                    <div
                      style={{
                        border: '1px solid var(--vx-border)',
                        borderRadius: 10,
                        padding: 10,
                        background: 'rgba(255,255,255,0.02)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 8,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        <span>
                          Deposits ({filteredDeposits.length}/{(reportData.approvedDeposits || []).length})
                        </span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="vx-btn-ghost"
                            style={{ height: 22, padding: '0 7px', fontSize: '0.66rem' }}
                            onClick={() => setExcludedDepositUids(new Set())}
                          >
                            All
                          </button>
                          <button
                            type="button"
                            className="vx-btn-ghost"
                            style={{ height: 22, padding: '0 7px', fontSize: '0.66rem' }}
                            onClick={() =>
                              setExcludedDepositUids(
                                new Set((reportData.approvedDeposits || []).map((d) => d.uid))
                              )
                            }
                          >
                            None
                          </button>
                        </div>
                      </div>
                      <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {(reportData.approvedDeposits || []).map((d) => {
                          const checked = !excludedDepositUids.has(d.uid);
                          return (
                            <label
                              key={d.uid}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 7,
                                fontSize: '0.71rem',
                                cursor: 'pointer',
                                opacity: checked ? 1 : 0.45,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setExcludedDepositUids((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(d.uid)) next.delete(d.uid);
                                    else next.add(d.uid);
                                    return next;
                                  })
                                }
                              />
                              <span style={{ flex: 1 }}>
                                <strong>{d.uid}</strong> @{d.username} • ${Number(d.amountUsd || 0).toFixed(0)} (
                                {d.isFreeAccount ? 'FREE' : 'PAID'})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      style={{
                        border: '1px solid var(--vx-border)',
                        borderRadius: 10,
                        padding: 10,
                        background: 'rgba(255,255,255,0.02)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 8,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        <span>
                          Withdrawals ({filteredWithdrawals.length}/{(reportData.withdrawals || []).length})
                        </span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="vx-btn-ghost"
                            style={{ height: 22, padding: '0 7px', fontSize: '0.66rem' }}
                            onClick={() => setExcludedWithdrawalIds(new Set())}
                          >
                            All
                          </button>
                          <button
                            type="button"
                            className="vx-btn-ghost"
                            style={{ height: 22, padding: '0 7px', fontSize: '0.66rem' }}
                            onClick={() =>
                              setExcludedWithdrawalIds(
                                new Set((reportData.withdrawals || []).map((w) => w.id))
                              )
                            }
                          >
                            None
                          </button>
                        </div>
                      </div>
                      <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {(reportData.withdrawals || []).map((w) => {
                          const checked = !excludedWithdrawalIds.has(w.id);
                          return (
                            <label
                              key={w.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 7,
                                fontSize: '0.71rem',
                                cursor: 'pointer',
                                opacity: checked ? 1 : 0.45,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setExcludedWithdrawalIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(w.id)) next.delete(w.id);
                                    else next.add(w.id);
                                    return next;
                                  })
                                }
                              />
                              <span style={{ flex: 1 }}>
                                <strong>{w.id}</strong> @{w.username} • ${Number(w.amountUsd || 0).toFixed(2)} ({w.payoutMethod})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="vx-btn-ghost"
                    style={{ height: 38 }}
                    onClick={() => setReportModalOpen(false)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="vx-btn-primary"
                    style={{ width: 'auto', padding: '0 18px', height: 38 }}
                    onClick={handlePrintSalesPdf}
                  >
                    <Printer size={15} /> Export / Print PDF Report
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

