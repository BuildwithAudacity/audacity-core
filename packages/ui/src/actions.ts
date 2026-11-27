export interface TxArg {
  type: string;
  value: string | number | boolean;
}

export interface ActionRequest {
  apiUrl: string;
  source: string;
  contract: string;
  method: string;
  args: TxArg[];
  sign: (xdr: string, passphrase: string) => Promise<string>;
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

async function errorDetail(response: Response, fallback: string): Promise<Error> {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  const parts = [payload.error, payload.status, payload.hash].filter(Boolean).map(String);
  return new Error(parts.length ? parts.join(' — ') : `${fallback}: ${response.status}`);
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
    throw new Error(result.error ?? `transaction ${result.status}`);
  }
  return { ...result, xdr: built.xdr };
}
