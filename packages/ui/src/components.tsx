import type { ReactNode } from 'react';
import { fromSmallestUnits } from './format.ts';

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
    <section style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-card)', padding: 20, marginBottom: 20 }}>
      {title && <h2 style={{ fontSize: 16, margin: '0 0 14px' }}>{title}</h2>}
      {children}
    </section>
  );
}

export function DataTable({ headers, rows, empty, numericColumns = [], narrowCards = true }: {
  headers: string[];
  rows: ReactNode[][];
  empty?: ReactNode;
  numericColumns?: number[];
  /** Set false for ledgers that must stay a table on every screen width. */
  narrowCards?: boolean;
}) {
  const numeric = (index: number) => numericColumns.includes(index);
  const cellStyle = (index: number): React.CSSProperties => ({
    padding: '10px 12px',
    borderBottom: '1px solid var(--border)',
    textAlign: numeric(index) ? 'right' : 'left',
    fontWeight: numeric(index) ? 500 : 400,
    fontVariantNumeric: numeric(index) ? 'tabular-nums' : 'normal',
  });
  const headStyle = (index: number): React.CSSProperties => ({
    textAlign: numeric(index) ? 'right' : 'left',
    padding: '10px 12px',
    background: 'var(--bg-muted)',
    color: 'var(--text-secondary)',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.05em',
  });

  const table = (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
        <thead><tr>{headers.map((h, i) => <th key={h} style={headStyle(i)}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`wide-${i}`}>
              {row.map((cell, j) => <td key={j} style={cellStyle(j)}>{cell}</td>)}
            </tr>
          ))}
          {!rows.length && (
            <tr><td colSpan={headers.length} style={{ padding: 12 }}>{empty ?? 'Nothing here yet.'}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );

  if (!narrowCards) return table;

  return (
    <>
      <div className="ui-wide-only">{table}</div>
      <div className="ui-narrow-only">
        {rows.map((row, i) => (
          <div key={`narrow-${i}`} style={{
            border: '1px solid var(--border)', borderRadius: 'var(--radius-control)', padding: 12,
          }}
          >
            {row.map((cell, j) => (
              <div key={j} style={{
                display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0',
              }}
              >
                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{headers[j]}</span>
                <span style={{ fontSize: 13, textAlign: 'right', fontWeight: numeric(j) ? 500 : 400 }}>
                  {cell}
                </span>
              </div>
            ))}
          </div>
        ))}
        {!rows.length && <div style={{ padding: 12 }}>{empty ?? 'Nothing here yet.'}</div>}
      </div>
    </>
  );
}

/** First thing a role sees: one sentence, one reason, one primary action. */
export function NextStep({ sentence, reason, action }: {
  sentence: string;
  reason?: string;
  action: ReactNode;
}) {
  return (
    <section style={{
      background: 'var(--accent-soft)', border: '1px solid var(--border)',
      borderRadius: 'var(--radius-card)', padding: 16, marginBottom: 20,
      display: 'grid', gap: 8,
    }}
    >
      <span style={{ fontSize: 11, letterSpacing: '0.05em', color: 'var(--text-muted)' }}>NEXT STEP</span>
      <p style={{ fontSize: 16, margin: 0, maxWidth: 720 }}>{sentence}</p>
      {reason && <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>{reason}</p>}
      <div>{action}</div>
    </section>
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
        display: 'inline-block', background: deprecated ? 'var(--bg-muted)' : 'var(--success-bg)',
        color: deprecated ? 'var(--text-secondary)' : 'var(--success-text)', borderRadius: 'var(--radius-badge)',
        padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap',
      }}
    >
      {deprecated ? 'Old: ' : 'Active: '}{label} ({address.slice(0, 8)}…)
    </span>
  );
}

/** Product header shared by all four apps. `children` is the wallet area. */
export function AppHeader({ title, role, network, children }: {
  title: string;
  role: string;
  network?: string;
  children?: ReactNode;
}) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 20 }}>
      <strong style={{ fontSize: 18 }}>{title}</strong>
      <span style={{ background: 'var(--accent-soft)', color: 'var(--text-primary)', borderRadius: 'var(--radius-badge)', padding: '2px 8px', fontSize: 11 }}>{role}</span>
      {network && (
        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          Network: <strong>{network.includes('Test') ? 'Testnet' : network}</strong>
        </span>
      )}
      {children && <div style={{ marginInlineStart: 'auto' }}>{children}</div>}
    </header>
  );
}

/** Thin at-a-glance strip under the header. */
export function StatusStrip({ items }: {
  items: Array<{ label: string; value: string; tone?: 'normal' | 'success' | 'warning' | 'danger' }>;
}) {
  const color = {
    normal: 'var(--text-secondary)', success: 'var(--success-text)',
    warning: 'var(--warning-text)', danger: 'var(--danger-text)',
  };
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 20px' }}>
      {items.map((item) => (
        <span key={item.label} style={{ color: color[item.tone ?? 'normal'] }}>
          {item.label}: <strong>{item.value}</strong>
        </span>
      ))}
    </div>
  );
}

/** Result or error placed next to the action that produced it. */
export function ActionResult({ message, tone = 'info', hash }: {
  message: string;
  tone?: 'info' | 'error' | 'success';
  hash?: string;
}) {
  if (!message) return null;
  const background = tone === 'error' ? 'var(--danger-bg)' : tone === 'success' ? 'var(--success-bg)' : 'var(--bg-surface)';
  const color = tone === 'error' ? 'var(--danger-text)' : tone === 'success' ? 'var(--success-text)' : 'var(--text-secondary)';
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} style={{ background, color, border: '1px solid var(--border)', borderRadius: 'var(--radius-control)', padding: 8, fontSize: 12, margin: 0 }}>
      {message}
      {hash && (
        <>
          {' '}
          <a href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer">
            View transaction
          </a>
        </>
      )}
    </p>
  );
}

/** Native, keyboard-friendly disclosure for technical controls. */
export function Advanced({ label = 'Advanced', children }: { label?: string; children: ReactNode }) {
  return (
    <details style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-control)', padding: 8 }}>
      <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--accent-solid)' }}>{label}</summary>
      <div style={{ marginTop: 8 }}>{children}</div>
    </details>
  );
}

/** Empty state with orientation and one next step. */
export function EmptyState({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div style={{ padding: 12, color: 'var(--text-secondary)' }}>
      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{title}</strong>
      <span style={{ display: 'block', fontSize: 12, marginTop: 4 }}>{hint}</span>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

/** Human-readable 7dp amount with tabular figures. */
export function Amount({ value, digits = 4, emphasis = 'normal' }: {
  value: unknown;
  digits?: number;
  emphasis?: 'normal' | 'large';
}) {
  return (
    <span
      className="tabular"
      style={emphasis === 'large'
        ? { fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }
        : { fontWeight: 500 }}
    >
      {fromSmallestUnits(value, digits)}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    Repaid: '#d1fae5', Defaulted: '#fee2e2', Late: '#fef3c7', Funded: '#dbeafe', Verified: '#e0e7ff',
  };
  return (
    <span style={{ background: colors[status] ?? 'var(--bg-muted)', borderRadius: 'var(--radius-badge)', padding: '2px 8px', fontSize: 11 }}>
      {status}
    </span>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div style={{ background: 'var(--warning-bg)', border: '1px solid var(--border-strong)', color: 'var(--warning-text)', padding: 12, borderRadius: 'var(--radius-control)', marginBottom: 16 }}>
      {children}
    </div>
  );
}
