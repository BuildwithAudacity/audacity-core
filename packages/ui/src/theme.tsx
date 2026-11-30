// Shared design tokens. Visual language follows the shadcn "rhea" neutral
// preset (b27GcrRo): neutral surfaces, Inter-style typography and lucide-like
// icon sizing. Values are CSS variables so apps can be re-themed without
// rewriting components. See docs/UI-DIRECTION.md.

export const tokens = {
  // Neutral ramps (shadcn neutral baseColor)
  bgPage: '#fafafa',
  bgSurface: '#ffffff',
  bgMuted: '#f5f5f5',
  textPrimary: '#171717',
  textSecondary: '#737373',
  textMuted: '#a3a3a3',
  border: '#e5e5e5',
  borderStrong: '#d4d4d4',

  // Accent is kept subdued, as in shadcn's neutral theme.
  accentSolid: '#262626',
  accentText: '#ffffff',
  accentSoft: '#f5f5f5',

  // Semantic status roles. Text is paired with icons/labels, never colour alone.
  successText: '#166534',
  successBg: '#dcfce7',
  warningText: '#92400e',
  warningBg: '#fffbeb',
  dangerText: '#991b1b',
  dangerBg: '#fee2e2',
  infoText: '#1e40af',
  infoBg: '#dbeafe',

  // Typography: Inter stack, shadcn-style scale.
  fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  fontMono: 'ui-monospace, SFMono-Regular, Menlo, monospace',

  // Radius scale matching shadcn's "default" radius preset.
  radiusCard: '12px',
  radiusControl: '8px',
  radiusBadge: '999px',
} as const;

/** Injects the tokens and base interaction rules once per page. */
export function UiStyles() {
  return (
    <style>{`
      :root {
        --bg-page: ${tokens.bgPage};
        --bg-surface: ${tokens.bgSurface};
        --bg-muted: ${tokens.bgMuted};
        --text-primary: ${tokens.textPrimary};
        --text-secondary: ${tokens.textSecondary};
        --text-muted: ${tokens.textMuted};
        --border: ${tokens.border};
        --border-strong: ${tokens.borderStrong};
        --accent-solid: ${tokens.accentSolid};
        --accent-text: ${tokens.accentText};
        --accent-soft: ${tokens.accentSoft};
        --success-text: ${tokens.successText};
        --success-bg: ${tokens.successBg};
        --warning-text: ${tokens.warningText};
        --warning-bg: ${tokens.warningBg};
        --danger-text: ${tokens.dangerText};
        --danger-bg: ${tokens.dangerBg};
        --info-text: ${tokens.infoText};
        --info-bg: ${tokens.infoBg};
        --font-sans: ${tokens.fontSans};
        --font-mono: ${tokens.fontMono};
        --radius-card: ${tokens.radiusCard};
        --radius-control: ${tokens.radiusControl};
        --radius-badge: ${tokens.radiusBadge};
      }
      .dark {
        --bg-page: #0a0a0a;
        --bg-surface: #171717;
        --bg-muted: #262626;
        --text-primary: #fafafa;
        --text-secondary: #a3a3a3;
        --text-muted: #737373;
        --border: #262626;
        --border-strong: #404040;
        --accent-solid: #fafafa;
        --accent-text: #171717;
        --accent-soft: #262626;
        --success-text: #86efac;
        --success-bg: #14532d;
        --warning-text: #fcd34d;
        --warning-bg: #78350f;
        --danger-text: #fca5a5;
        --danger-bg: #7f1d1d;
        --info-text: #93c5fd;
        --info-bg: #1e3a8a;
      }
      body {
        background: var(--bg-page);
        color: var(--text-primary);
        font-family: var(--font-sans);
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      :focus-visible { outline: 2px solid var(--accent-solid); outline-offset: 2px; }
      .tabular { font-variant-numeric: tabular-nums; }
      h1 { letter-spacing: -0.02em; }
      button { transition: background-color 150ms ease-out, opacity 150ms ease-out; }
      button:not(:disabled):active { transform: scale(0.96); transition: transform 150ms ease-out; }
      @media (hover: hover) {
        .ui-button-outline:hover, .ui-button-ghost:hover { background: var(--bg-muted); }
        .ui-button-primary:hover { opacity: 0.9; }
      }
      .ui-wide-only { display: block; }
      .ui-narrow-only { display: none; }
      .ui-form { display: grid; gap: 12px; }
      .ui-form label { display: grid; gap: 4px; font-size: 12px; color: var(--text-secondary); }
      .ui-form input, .ui-form select, .ui-form textarea { width: 100%; max-width: 420px; }
      .ui-form > .ui-button { justify-self: start; }
      @media (max-width: 1100px) {
        .ui-wide-only { display: none; }
        .ui-narrow-only { display: grid; gap: 10px; }
      }
      @media (prefers-reduced-motion: reduce) {
        button, button:not(:disabled):active { transition: opacity 150ms ease-out; transform: none; }
      }
    `}</style>
  );
}
