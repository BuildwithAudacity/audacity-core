/** Strip runtime prefixes from thrown errors so UI messages stay plain. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^(?:error:\s*|Error:\s*)+/i, '').trim();
}

export interface TxArg {
  type: string;
  value: string | number | boolean | Record<string, unknown>;
}

export type TxStage = 'building' | 'signing' | 'submitting' | 'confirmed' | 'error';

export interface TxProgressState {
  stage: TxStage;
  label: string;
  method: string;
  hash?: string;
  error?: string;
}

const METHOD_LABELS: Record<string, string> = {
  request_deposit: 'Investment request',
  request_withdraw: 'Cash-out request',
  cancel_request: 'Cancel request',
  register: 'Invoice submission',
  verify: 'Invoice verification',
  reject: 'Return invoice',
  fund_invoice: 'Advance draw',
  post_repayment: 'Customer repayment',
  post_recovery: 'Recovery payment',
  mark_late: 'Mark invoice late',
  mark_default: 'Mark invoice default',
  whitelist: 'Wallet approval',
  unwhitelist: 'Remove wallet approval',
  close_epoch: 'Close round',
  set_paused: 'Pool status update',
  set_params: 'Pool parameters update',
  create_pool: 'Create pool',
  upgrade: 'Contract upgrade',
  migrate: 'Storage migration',
  trust: 'USDT trustline',
};

let currentTxProgress: TxProgressState | null = null;
let autoClearTimer: ReturnType<typeof setTimeout> | null = null;
const txListeners = new Set<() => void>();

function notifyTxListeners() {
  for (const fn of txListeners) fn();
}

export function setTxProgress(next: TxProgressState | null, autoClearMs?: number): void {
  if (autoClearTimer) {
    clearTimeout(autoClearTimer);
    autoClearTimer = null;
  }
  currentTxProgress = next;
  notifyTxListeners();
  if (next && autoClearMs && autoClearMs > 0) {
    autoClearTimer = setTimeout(() => {
      if (currentTxProgress === next) {
        currentTxProgress = null;
        notifyTxListeners();
      }
    }, autoClearMs);
  }
}

export function getTxProgress(): TxProgressState | null {
  return currentTxProgress;
}

export function clearTxProgress(): void {
  setTxProgress(null);
}

export function subscribeTxProgress(listener: () => void): () => void {
  txListeners.add(listener);
  return () => {
    txListeners.delete(listener);
  };
}

export function txStageButtonLabel(stage: TxStage | null | undefined, fallback = 'Working…'): string {
  switch (stage) {
    case 'building':
      return 'Preparing…';
    case 'signing':
      return 'Confirm in Varial…';
    case 'submitting':
      return 'Confirming on Stellar…';
    default:
      return fallback;
  }
}

export interface ActionRequest {
  apiUrl: string;
  source: string;
  contract: string;
  method: string;
  args: TxArg[];
  sign: (xdr: string, passphrase: string) => Promise<string>;
  label?: string;
  onStage?: (stage: TxStage) => void;
}

/** Merge two wallet signatures into one transaction and submit it. */
export async function combineAndSubmit(apiUrl: string, signedXdrs: string[], label = 'Two-key action'): Promise<{ hash?: string; status?: string; xdr: string }> {
  setTxProgress({ stage: 'submitting', label, method: 'combine' });
  try {
    const combined = await fetch(`${apiUrl}/tx/combine`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedXdrs }),
    });
    if (!combined.ok) throw await errorDetail(combined, 'combine failed');
    const { xdr } = await combined.json() as { xdr: string };
    const submit = await fetch(`${apiUrl}/tx/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedXdr: xdr }),
    });
    if (!submit.ok) throw await errorDetail(submit, 'submit failed');
    const result = await submit.json() as { hash?: string; status?: string; error?: string };
    if (result.status === 'FAILED' || result.status === 'ERROR') {
      throw new Error(explainContractError(result.error ?? `transaction ${result.status}`));
    }
    setTxProgress({ stage: 'confirmed', label, method: 'combine', hash: result.hash }, 6000);
    return { ...result, xdr };
  } catch (e) {
    setTxProgress({ stage: 'error', label, method: 'combine', error: errorMessage(e) }, 7000);
    throw e;
  }
}

export interface UnsignedRequest {
  apiUrl: string;
  source: string;
  contract: string;
  method: string;
  args: TxArg[];
}

/** Build unsigned XDR without signing — first step of a multisig action. */
export async function buildUnsignedXdr(req: UnsignedRequest): Promise<{ xdr: string; networkPassphrase: string }> {
  const response = await fetch(`${req.apiUrl}/tx/build`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: req.source, contract: req.contract, method: req.method, args: req.args }),
  });
  if (!response.ok) throw new Error(`build failed: ${response.status}`);
  return await response.json() as { xdr: string; networkPassphrase: string };
}

const CONTRACT_ERRORS: Record<number, string> = {
  100: 'MathOverflow',
  101: 'InvalidAmount',
  102: 'Unauthorized',
  103: 'NotWhitelisted (wallet must be allowlisted by ops)',
  104: 'DuplicateInvoice (shipper + invoice number already used)',
  105: 'InvalidStatus (wrong state for this action)',
  106: 'InvalidConfig (shipper not approved, or tenor outside pool limits)',
  107: 'Paused (pool paused, or too many late invoices)',
  108: 'InsufficientCash (not enough USDT liquidity in the pool)',
  109: 'LimitExceeded (concentration cap or minimum junior ratio)',
  110: 'AlreadyInitialized',
  111: 'UnknownInvoice',
  112: 'UnsupportedAsset',
  113: 'ZeroShares',
  114: 'ZeroAssets',
  115: 'InsufficientBalance',
  116: 'InsufficientAllowance',
  117: 'InvalidVersion',
};

function explainContractError(text: string): string {
  const match = text.match(/Contract,\s*#(\d+)/);
  if (!match) return text;
  const meaning = CONTRACT_ERRORS[Number(match[1])];
  return meaning ? `${text} — ${meaning}` : text;
}

async function errorDetail(response: Response, fallback: string): Promise<Error> {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  const parts = [payload.error, payload.status, payload.hash].filter(Boolean).map(String);
  return new Error(parts.length ? explainContractError(parts.join(' — ')) : `${fallback}: ${response.status}`);
}

/** Build unsigned XDR via the API, sign in the wallet, submit the signed XDR. */
export async function performAction(req: ActionRequest): Promise<{ hash?: string; status?: string; xdr: string }> {
  const label = req.label ?? METHOD_LABELS[req.method] ?? 'Transaction';
  const emit = (stage: TxStage, extra?: { hash?: string; error?: string }, autoClearMs?: number) => {
    req.onStage?.(stage);
    setTxProgress({ stage, label, method: req.method, ...extra }, autoClearMs);
  };
  emit('building');
  try {
    const build = await fetch(`${req.apiUrl}/tx/build`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: req.source, contract: req.contract, method: req.method, args: req.args }),
    });
    if (!build.ok) throw await errorDetail(build, 'build failed');
    const built = await build.json() as { xdr: string; networkPassphrase: string };
    emit('signing');
    const signedXdr = await req.sign(built.xdr, built.networkPassphrase);
    emit('submitting');
    const submit = await fetch(`${req.apiUrl}/tx/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedXdr }),
    });
    if (!submit.ok) throw await errorDetail(submit, 'submit failed');
    const result = await submit.json() as { hash?: string; status?: string; error?: string };
    if (result.status === 'FAILED' || result.status === 'ERROR') {
      throw new Error(explainContractError(result.error ?? `transaction ${result.status}`));
    }
    emit('confirmed', { hash: result.hash }, 6000);
    return { ...result, xdr: built.xdr };
  } catch (e) {
    emit('error', { error: errorMessage(e) }, 7000);
    throw e;
  }
}
