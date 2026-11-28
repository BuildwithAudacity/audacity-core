import type { ReactNode } from 'react';

export function PageShell({ title, subtitle, children }: {
  title: string; subtitle?: string; children: ReactNode;
}) {
  return (
    <main style={{ maxWidth: 1080, margin: '0 auto', padding: '40px 24px 80px', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 30, margin: '0 0 4px', letterSpacing: '-0.02em' }}>{title}</h1>
      {subtitle && <p style={{ color: '#6b7280', margin: '0 0 24px' }}>{subtitle}</p>}
      {children}
    </main>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, marginBottom: 20 }}>
      {title && <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>{title}</h2>}
      {children}
    </section>
  );
}

export function DataTable({ headers, rows, empty }: {
  headers: string[];
  rows: ReactNode[][];
  empty?: ReactNode;
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} style={{ textAlign: 'left', padding: '8px 10px', background: '#f9fafb', color: '#4b5563' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => <td key={j} style={{ padding: '8px 10px', borderBottom: '1px solid #f0f1f3' }}>{cell}</td>)}
            </tr>
          ))}
          {!rows.length && (
            <tr><td colSpan={headers.length} style={{ padding: 12, color: '#9ca3af' }}>
              {empty ?? 'Nothing here yet.'}
            </td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Compact, at-a-glance label for the pool an invoice belongs to. */
export function PoolBadge({ label, address, deprecated }: {
  label: string;
  address: string;
  deprecated: boolean;
}) {
  return (
    <span
      title={address}
      style={{
        display: 'inline-block', background: deprecated ? '#f3f4f6' : '#dcfce7',
        color: deprecated ? '#6b7280' : '#166534', borderRadius: 999,
        padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap',
      }}
    >
      {deprecated ? 'Old: ' : 'Active: '}{label} ({address.slice(0, 8)}…)
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    Repaid: '#d1fae5', Defaulted: '#fee2e2', Late: '#fef3c7', Funded: '#dbeafe', Verified: '#e0e7ff',
  };
  return (
    <span style={{ background: colors[status] ?? '#f3f4f6', borderRadius: 999, padding: '2px 8px', fontSize: 11 }}>
      {status}
    </span>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: 12, borderRadius: 8, marginBottom: 16 }}>
      {children}
    </div>
  );
}
