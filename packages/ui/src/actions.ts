/** Strip runtime prefixes from thrown errors so UI messages stay plain. */
export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^(?:error:\s*|Error:\s*)+/i, '').trim();
}

export interface TxArg {
  type: string;
  value: string | number | boolean | Record<string, unknown>;
}

export interface ActionRequest {
  apiUrl: string;
  source: string;
  contract: string;
  method: string;
  args: TxArg[];
  sign: (xdr: string, passphrase: string) => Promise<string>;
}

/** Merge two wallet signatures into one transaction and submit it. */
export async function combineAndSubmit(apiUrl: string, signedXdrs: string[]): Promise<{ hash?: string; status?: string; xdr: string }> {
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
  return { ...result, xdr };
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
  const build = await fetch(`${req.apiUrl}/tx/build`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: req.source, contract: req.contract, method: req.method, args: req.args }),
  });
  if (!build.ok) throw await errorDetail(build, 'build failed');
  const built = await build.json() as { xdr: string; networkPassphrase: string };
  const signedXdr = await req.sign(built.xdr, built.networkPassphrase);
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
  return { ...result, xdr: built.xdr };
}
