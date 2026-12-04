'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconClose,
  IconPlus,
  IconTruck,
  apiJson,
  authedApiJson,
  errorMessage,
  fmtMoney,
  fromUnits,
  useWallet,
  type ApiCarrier,
} from '@audacity/ui';
import { OriginatorShell } from './originator-shell.tsx';
import { useOriginator } from './originator-context.tsx';

export function OrgCarriersView() {
  const wallet = useWallet();
  const { invoices, activeWallet } = useOriginator();
  const [showModal, setShowModal] = useState(false);
  const [savedCarriers, setSavedCarriers] = useState<ApiCarrier[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [rc, setRc] = useState('');
  const [city, setCity] = useState('');
  const [trucks, setTrucks] = useState('');
  const [phone, setPhone] = useState('');

  const loadCarriers = useCallback(async () => {
    try {
      const qs = activeWallet ? `?originator=${encodeURIComponent(activeWallet)}` : '';
      const list = await apiJson<ApiCarrier[]>(`/carriers${qs}`);
      setSavedCarriers(list);
    } catch {
      setSavedCarriers([]);
    }
  }, [activeWallet]);

  useEffect(() => {
    void loadCarriers();
  }, [loadCarriers]);

  // Merge persisted carriers from Postgres with live invoice metrics (`seller_ref`)
  const rows = useMemo(() => {
    const map = new Map<
      string,
      { id?: number | string; name: string; rc: string; city: string; trucks: string; phone: string; funded: number; paidOut: number; late: number; defaulted: number }
    >();
    for (const c of savedCarriers) {
      map.set(c.name, {
        id: c.id,
        name: c.name,
        rc: c.rc_number || '',
        city: c.city || '—',
        trucks: c.trucks ? String(c.trucks) : '—',
        phone: c.phone || '',
        funded: 0,
        paidOut: 0,
        late: 0,
        defaulted: 0,
      });
    }
    for (const inv of invoices) {
      const key = (inv.seller_ref || 'Carrier').trim();
      const cur = map.get(key) ?? {
        name: key,
        rc: '',
        city: 'Lagos',
        trucks: '—',
        phone: '',
        funded: 0,
        paidOut: 0,
        late: 0,
        defaulted: 0,
      };
      if (inv.status !== 'Registered' && inv.status !== 'Rejected') {
        cur.funded += 1;
        cur.paidOut += fromUnits(inv.advance);
      }
      if (inv.status === 'Late') cur.late += 1;
      if (inv.status === 'Defaulted') cur.defaulted += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.paidOut - a.paidOut || a.name.localeCompare(b.name));
  }, [invoices, savedCarriers]);

  async function handleSaveCarrier() {
    if (!name.trim()) {
      setErr('Enter the carrier company name.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const originAddr = wallet.address ?? await wallet.connect();
      await authedApiJson<ApiCarrier>('/carriers', wallet, {
        method: 'POST',
        body: JSON.stringify({
          originator: originAddr,
          name: name.trim(),
          rc_number: rc.trim(),
          city: city.trim(),
          trucks: Number(trucks) || 0,
          phone: phone.trim(),
        }),
      });
      await loadCarriers();
      setName('');
      setRc('');
      setCity('');
      setTrucks('');
      setPhone('');
      setShowModal(false);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <OriginatorShell active="carriers">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ display: 'grid', gap: 6, maxWidth: 620 }}>
          <h1 className="au-h1">Carriers</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            The haulage companies you bring invoices for. Add a carrier once, then pick them when you add an invoice.
          </p>
        </div>
        <button type="button" className="au-btn primary" onClick={() => setShowModal(true)}>
          <IconPlus size="s14" /> Add carrier
        </button>
      </div>

      <div className="au-scroll">
        <table className="au-table" style={{ minWidth: 900 }}>
          <thead>
            <tr>
              <th>Carrier</th>
              <th>Based in</th>
              <th className="r">Trucks</th>
              <th className="r">Invoices funded</th>
              <th className="r">Paid out (USDT)</th>
              <th>Payments</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-3)', padding: '24px 12px' }}>
                  No carriers yet. Add a carrier or register your first invoice.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const chip = r.defaulted > 0
                  ? { cls: 'negative', label: `${r.defaulted} not repaid` }
                  : r.late > 0
                    ? { cls: 'warning', label: `${r.late} late` }
                    : { cls: 'positive', label: 'On track' };
                return (
                  <tr key={r.name}>
                    <td className="key">
                      <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'var(--surface-50)',
                            border: '1px solid var(--line)',
                            color: 'var(--ink-2)',
                          }}
                        >
                          <IconTruck size="s14" />
                        </span>
                        {r.name}
                      </span>
                    </td>
                    <td>{r.city}</td>
                    <td className="r">{r.trucks}</td>
                    <td className="r">{r.funded}</td>
                    <td className="r">{fmtMoney(r.paidOut)}</td>
                    <td>
                      <span className={`au-chip ${chip.cls}`}>{chip.label}</span>
                    </td>
                    <td className="r">
                      <Link href="/invoices" className="au-btn ghost sm">Invoices</Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(12,13,15,.45)',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            zIndex: 50,
          }}
          onClick={() => setShowModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ac-title"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 520,
              background: 'var(--surface-0)',
              borderRadius: 8,
              boxShadow: 'var(--shadow-pop)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid var(--line)' }}>
              <h2 id="ac-title" className="au-h2">Add a carrier</h2>
              <button
                type="button"
                className="au-iconbtn"
                onClick={() => setShowModal(false)}
                aria-label="Close"
                style={{ cursor: 'pointer' }}
              >
                <IconClose />
              </button>
            </div>
            <div style={{ padding: 24, display: 'grid', gap: 16 }}>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Company name</span>
                <span className="au-input">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ogun Movers Ltd" />
                </span>
              </label>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Company registration number (RC)</span>
                <span className="au-input">
                  <input className="data" value={rc} onChange={(e) => setRc(e.target.value)} placeholder="RC 0000000" />
                </span>
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Based in</span>
                  <span className="au-input">
                    <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" />
                  </span>
                </label>
                <label className="au-field">
                  <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Number of trucks</span>
                  <span className="au-input">
                    <input className="data" inputMode="numeric" value={trucks} onChange={(e) => setTrucks(e.target.value)} placeholder="0" />
                  </span>
                </label>
              </div>
              <label className="au-field">
                <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Contact phone</span>
                <span className="au-input">
                  <input className="data" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234" />
                </span>
              </label>
              {err && (
                <div className="au-banner negative">
                  <span>{err}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', padding: '16px 24px', borderTop: '1px solid var(--line)' }}>
              <button type="button" className="au-btn secondary sm" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="button" className="au-btn primary sm" disabled={saving} onClick={() => void handleSaveCarrier()}>
                {saving ? 'Saving…' : 'Add carrier'}
              </button>
            </div>
          </div>
        </div>
      )}
    </OriginatorShell>
  );
}
