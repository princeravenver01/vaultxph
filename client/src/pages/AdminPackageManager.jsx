import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Layers,
  Lock,
  Plus,
  Save,
  Settings,
  Trash2,
  X,
} from 'lucide-react';

export default function AdminPackageManager() {
  const [packages, setPackages] = useState([]);
  const [settings, setSettings] = useState({
    incrementDays: 5,
    maxEarningPct: 300,
    minWithdrawUsd: 5,
    cryptoWalletAddress: 'TNSXVM4Krrtr2P2kem6CsmQpWoRhnSaD2J',
    phpRate: 58,
  });
  const [toast, setToast] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState(null);
  const [form, setForm] = useState({
    name: '',
    priceUsd: '',
    startingRate: '',
    maxRate: '',
    incrementDays: '5',
    sortOrder: '',
    isPopular: false,
    hasCustomRules: false,
    customMinWithdrawUsd: '5',
    customMaxEarningPct: '300',
  });
  const [modalError, setModalError] = useState('');
  const [savingPkg, setSavingPkg] = useState(false);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/packages/catalog');
      if (res.ok) {
        const data = await res.json();
        setPackages(data.packages || []);
        if (data.settings) setSettings(data.settings);
      }
    } catch (err) {
      console.error('Failed to load catalog:', err);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch('/api/packages/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.settings) setSettings(data.settings);
        showToast(data.message || 'Platform settings saved.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const openCreateModal = () => {
    setEditingSlug(null);
    setForm({
      name: '',
      priceUsd: '',
      startingRate: '0.80',
      maxRate: '1.50',
      incrementDays: String(settings.incrementDays || 5),
      sortOrder: String(packages.length + 1),
      isPopular: false,
      hasCustomRules: false,
      customMinWithdrawUsd: String(settings.minWithdrawUsd || 5),
      customMaxEarningPct: String(settings.maxEarningPct || 300),
    });
    setModalError('');
    setModalOpen(true);
  };

  const openEditModal = (pkg) => {
    setEditingSlug(pkg.slug);
    setForm({
      name: pkg.name,
      priceUsd: String(pkg.priceUsd),
      startingRate: String(pkg.startingRate),
      maxRate: String(pkg.maxRate),
      incrementDays: String(pkg.incrementDays || settings.incrementDays || 5),
      sortOrder: String(pkg.sortOrder || 1),
      isPopular: Boolean(pkg.isPopular),
      hasCustomRules: Boolean(pkg.hasCustomRules),
      customMinWithdrawUsd: String(pkg.customMinWithdrawUsd ?? settings.minWithdrawUsd ?? 5),
      customMaxEarningPct: String(pkg.customMaxEarningPct ?? settings.maxEarningPct ?? 300),
    });
    setModalError('');
    setModalOpen(true);
  };

  const handleSavePackage = async (e) => {
    e.preventDefault();
    setModalError('');

    if (Number(form.maxRate) < Number(form.startingRate)) {
      setModalError('Max rate must be greater than or equal to starting rate.');
      return;
    }

    setSavingPkg(true);
    try {
      const url = editingSlug
        ? `/api/packages/admin/packages/${editingSlug}`
        : '/api/packages/admin/packages';
      const method = editingSlug ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          priceUsd: Number(form.priceUsd),
          startingRate: Number(form.startingRate),
          maxRate: Number(form.maxRate),
          incrementDays: Number(form.incrementDays || settings.incrementDays || 5),
          sortOrder: Number(form.sortOrder || 1),
          isPopular: form.isPopular,
          hasCustomRules: form.hasCustomRules,
          customMinWithdrawUsd: form.hasCustomRules ? Number(form.customMinWithdrawUsd) : null,
          customMaxEarningPct: form.hasCustomRules ? Number(form.customMaxEarningPct) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.message || 'Unable to save package.');
        return;
      }
      setModalOpen(false);
      showToast(data.message);
      await loadCatalog();
    } catch {
      setModalError('Network error while saving package.');
    } finally {
      setSavingPkg(false);
    }
  };

  const handleDeletePackage = async (pkg) => {
    if (!window.confirm(`Delete "${pkg.name}" ($${pkg.priceUsd}) from catalog? Existing user purchases remain immutable.`)) {
      return;
    }
    const res = await fetch(`/api/packages/admin/packages/${pkg.slug}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message);
      await loadCatalog();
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

      {/* Header Banner */}
      <section className="vx-ov-hero">
        <div>
          <div className="vx-active-eyebrow">
            <Lock size={13} /> Immutable Snapshot Policy Active
          </div>
          <h1>
            Package <span>Manager</span>
          </h1>
          <p>
            Create, edit, or remove dynamic packages and global progression parameters. Existing
            user purchases remain permanently locked to their original terms.
          </p>
        </div>

        <button
          type="button"
          className="vx-btn-primary"
          style={{ width: 'auto', height: 40, padding: '0 18px' }}
          onClick={openCreateModal}
        >
          <Plus size={16} /> New Package
        </button>
      </section>

      {/* Global Platform Settings */}
      <section className="vx-ov-panel" aria-label="Global Package Settings">
        <div className="vx-ov-panel-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings size={16} color="var(--vx-gold)" /> Global Progression &amp; Payout Settings
          </h2>
        </div>

        <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="vx-grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <div className="vx-field">
              <label className="vx-label" htmlFor="incDays">
                Progression Days (to Max)
              </label>
              <input
                id="incDays"
                type="number"
                min="1"
                className="vx-input no-icon"
                value={settings.incrementDays}
                onChange={(e) => setSettings((s) => ({ ...s, incrementDays: e.target.value }))}
              />
            </div>

            <div className="vx-field">
              <label className="vx-label" htmlFor="maxCap">
                Max Earning Cap (%)
              </label>
              <input
                id="maxCap"
                type="number"
                min="100"
                className="vx-input no-icon"
                value={settings.maxEarningPct}
                onChange={(e) => setSettings((s) => ({ ...s, maxEarningPct: e.target.value }))}
              />
            </div>

            <div className="vx-field">
              <label className="vx-label" htmlFor="minWd">
                Min. Withdrawal ($)
              </label>
              <input
                id="minWd"
                type="number"
                min="0"
                step="0.5"
                className="vx-input no-icon"
                value={settings.minWithdrawUsd}
                onChange={(e) => setSettings((s) => ({ ...s, minWithdrawUsd: e.target.value }))}
              />
            </div>

            <div className="vx-field">
              <label className="vx-label" htmlFor="phpRate">
                GCash PHP / USD Rate
              </label>
              <input
                id="phpRate"
                type="number"
                min="1"
                step="0.1"
                className="vx-input no-icon"
                value={settings.phpRate}
                onChange={(e) => setSettings((s) => ({ ...s, phpRate: e.target.value }))}
              />
            </div>
          </div>

          <div className="vx-field">
            <label className="vx-label" htmlFor="trc20Wallet">
              VaultX USDT (TRC20) Receiving Wallet
            </label>
            <input
              id="trc20Wallet"
              type="text"
              className="vx-input no-icon"
              value={settings.cryptoWalletAddress}
              onChange={(e) => setSettings((s) => ({ ...s, cryptoWalletAddress: e.target.value }))}
            />
          </div>

          <button
            type="submit"
            className="vx-btn-primary"
            style={{ width: 'auto', alignSelf: 'flex-start', padding: '0 18px', height: 38 }}
            disabled={savingSettings}
          >
            <Save size={15} /> {savingSettings ? 'Saving...' : 'Save Platform Settings'}
          </button>
        </form>
      </section>

      {/* Dynamic Packages Catalog Table */}
      <section className="vx-vault-ledger" aria-label="Packages Catalog">
        <div className="vx-ledger-head">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} color="var(--vx-gold)" /> Active Catalog ({packages.length} Tiers)
          </h2>
        </div>

        <div className="vx-ledger-table">
          <div className="vx-ledger-row is-header">
            <span>Package</span>
            <span>Investment</span>
            <span>Rates</span>
            <span>Rules</span>
            <span>Highlight</span>
            <span>Actions</span>
          </div>

          {packages.map((pkg) => (
            <div key={pkg.slug} className="vx-ledger-row">
              <div>
                <strong style={{ color: 'var(--vx-text-primary)' }}>{pkg.name}</strong>
                <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                  Order #{pkg.sortOrder} • {pkg.slug}
                </div>
              </div>
              <strong style={{ color: 'var(--vx-gold)' }}>
                ${Number(pkg.priceUsd).toLocaleString()}
              </strong>
              <span>
                {Number(pkg.startingRate).toFixed(2)}% → {Number(pkg.maxRate).toFixed(2)}%
                <div style={{ fontSize: '0.68rem', color: 'var(--vx-text-muted)' }}>
                  Reaches max in {pkg.incrementDays || settings.incrementDays || 5} days
                </div>
              </span>
              <span>
                {pkg.hasCustomRules ? (
                  <span style={{ fontSize: '0.74rem', color: 'var(--vx-blue)', fontWeight: 600 }}>
                    Min ${pkg.customMinWithdrawUsd} • {pkg.customMaxEarningPct}% Cap
                  </span>
                ) : (
                  <span style={{ fontSize: '0.74rem', color: 'var(--vx-text-muted)' }}>
                    Global Defaults
                  </span>
                )}
              </span>
              <span>
                {pkg.isPopular ? (
                  <span
                    className="vx-feed-badge"
                    style={{ background: 'rgba(226, 193, 133, 0.14)', color: 'var(--vx-gold)' }}
                  >
                    Popular
                  </span>
                ) : (
                  <span style={{ color: 'var(--vx-text-muted)' }}>Standard</span>
                )}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="vx-icon-action"
                  style={{ width: 30, height: 30 }}
                  onClick={() => openEditModal(pkg)}
                  title="Edit Package"
                  aria-label={`Edit ${pkg.name}`}
                >
                  <Edit3 size={14} />
                </button>
                <button
                  type="button"
                  className="vx-icon-action"
                  style={{ width: 30, height: 30, color: 'var(--vx-error)' }}
                  onClick={() => handleDeletePackage(pkg)}
                  title="Delete Package"
                  aria-label={`Delete ${pkg.name}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="vx-modal-backdrop" onClick={() => setModalOpen(false)}>
          <div
            className="vx-modal-card"
            style={{ maxWidth: 460, gridTemplateColumns: '1fr', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vx-modal-head">
              <h3>
                {editingSlug ? 'Edit' : 'Create'}{' '}
                <span style={{ color: 'var(--vx-gold)' }}>Package</span>
              </h3>
              <button
                type="button"
                className="vx-icon-action"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSavePackage} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="vx-grid-2">
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgName">
                    Package Name
                  </label>
                  <input
                    id="pkgName"
                    type="text"
                    className="vx-input no-icon"
                    placeholder="e.g. Diamond"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgPrice">
                    Price (USD)
                  </label>
                  <input
                    id="pkgPrice"
                    type="number"
                    min="1"
                    step="1"
                    className="vx-input no-icon"
                    placeholder="500"
                    value={form.priceUsd}
                    onChange={(e) => setForm((p) => ({ ...p, priceUsd: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="vx-grid-2">
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgStart">
                    Starting Rate (%)
                  </label>
                  <input
                    id="pkgStart"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="vx-input no-icon"
                    value={form.startingRate}
                    onChange={(e) => setForm((p) => ({ ...p, startingRate: e.target.value }))}
                    required
                  />
                </div>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgMax">
                    Max Rate (%)
                  </label>
                  <input
                    id="pkgMax"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="vx-input no-icon"
                    value={form.maxRate}
                    onChange={(e) => setForm((p) => ({ ...p, maxRate: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="vx-grid-2" style={{ alignItems: 'center' }}>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgIncDays">
                    Days to Reach Max Rate
                  </label>
                  <input
                    id="pkgIncDays"
                    type="number"
                    min="1"
                    className="vx-input no-icon"
                    value={form.incrementDays}
                    onChange={(e) => setForm((p) => ({ ...p, incrementDays: e.target.value }))}
                    required
                  />
                </div>
                <div className="vx-field">
                  <label className="vx-label" htmlFor="pkgOrder">
                    Sort Order
                  </label>
                  <input
                    id="pkgOrder"
                    type="number"
                    min="1"
                    className="vx-input no-icon"
                    value={form.sortOrder}
                    onChange={(e) => setForm((p) => ({ ...p, sortOrder: e.target.value }))}
                  />
                </div>
              </div>

              <label className="vx-terms" style={{ marginTop: 2 }}>
                <input
                  type="checkbox"
                  checked={form.isPopular}
                  onChange={(e) => setForm((p) => ({ ...p, isPopular: e.target.checked }))}
                />
                <span>Mark as Popular</span>
              </label>

              {/* Special Toggle for Custom Min Withdrawal & Max Cap */}
              <div
                className="vx-setting-row"
                style={{ padding: '10px 12px', borderRadius: 10 }}
              >
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                    Custom Withdrawal &amp; Cap Rules
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--vx-text-muted)' }}>
                    Override global min withdrawal &amp; 300% cap for this package
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.hasCustomRules}
                  className={`vx-switch ${form.hasCustomRules ? 'is-on' : ''}`}
                  onClick={() =>
                    setForm((p) => ({ ...p, hasCustomRules: !p.hasCustomRules }))
                  }
                >
                  <span className="vx-switch-knob" />
                </button>
              </div>

              {form.hasCustomRules && (
                <div className="vx-grid-2">
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="customMinWd">
                      Custom Min. Withdrawal ($)
                    </label>
                    <input
                      id="customMinWd"
                      type="number"
                      min="0"
                      step="0.5"
                      className="vx-input no-icon"
                      value={form.customMinWithdrawUsd}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, customMinWithdrawUsd: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="vx-field">
                    <label className="vx-label" htmlFor="customMaxCap">
                      Custom Max Earning Cap (%)
                    </label>
                    <input
                      id="customMaxCap"
                      type="number"
                      min="100"
                      step="10"
                      className="vx-input no-icon"
                      value={form.customMaxEarningPct}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, customMaxEarningPct: e.target.value }))
                      }
                      required
                    />
                  </div>
                </div>
              )}

              {modalError && (
                <div className="vx-alert is-error" role="alert">
                  <span>{modalError}</span>
                </div>
              )}

              <button type="submit" className="vx-btn-primary" disabled={savingPkg}>
                {savingPkg ? 'Saving...' : editingSlug ? 'Save Changes' : 'Create Package'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

