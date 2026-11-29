// Shared design tokens. Values are CSS variables so an app can be re-themed
// without rewriting components. See docs/UI-DIRECTION.md.
export const tokens = {
  bgPage: '#f7f8fa',
  bgSurface: '#ffffff',
  textPrimary: '#111827',
  textSecondary: '#6b7280',
  border: '#e5e7eb',
  accentSolid: '#2563eb',
  successText: '#166534',
  successBg: '#dcfce7',
  warningText: '#92400e',
  warningBg: '#fffbeb',
  dangerText: '#991b1b',
  dangerBg: '#fee2e2',
} as const;

/** Injects the tokens and base interaction rules once per page. */
export function UiStyles() {
  return (
    <style>{`
      :root {
        --bg-page: ${tokens.bgPage};
        --bg-surface: ${tokens.bgSurface};
        --text-primary: ${tokens.textPrimary};
        --text-secondary: ${tokens.textSecondary};
        --border: ${tokens.border};
        --accent-solid: ${tokens.accentSolid};
        --success-text: ${tokens.successText};
        --success-bg: ${tokens.successBg};
        --warning-text: ${tokens.warningText};
        --warning-bg: ${tokens.warningBg};
        --danger-text: ${tokens.dangerText};
        --danger-bg: ${tokens.dangerBg};
      }
      body { background: var(--bg-page); color: var(--text-primary); }
      :focus-visible { outline: 2px solid var(--accent-solid); outline-offset: 2px; }
      .tabular { font-variant-numeric: tabular-nums; }
      button { transition: background-color 150ms ease-out, opacity 150ms ease-out; }
      button:not(:disabled):active { transform: scale(0.96); transition: transform 150ms ease-out; }
      @media (prefers-reduced-motion: reduce) {
        button, button:not(:disabled):active { transition: opacity 150ms ease-out; transform: none; }
      }
    `}</style>
  );
}
