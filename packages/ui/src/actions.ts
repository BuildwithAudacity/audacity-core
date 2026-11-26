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

/** Build unsigned XDR via the API, sign in the wallet, submit the signed XDR. */
export async function performAction(req: ActionRequest): Promise<{ hash?: string; status?: string; xdr: string }> {
  const build = await fetch(`${req.apiUrl}/tx/build`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: req.source, contract: req.contract, method: req.method, args: req.args }),
  });
  if (!build.ok) throw new Error(`build failed: ${build.status}`);
  const built = await build.json() as { xdr: string; networkPassphrase: string };
  const signedXdr = await req.sign(built.xdr, built.networkPassphrase);
  const submit = await fetch(`${req.apiUrl}/tx/submit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ signedXdr }),
  });
  if (!submit.ok) throw new Error(`submit failed: ${submit.status}`);
  const result = await submit.json() as { hash?: string; status?: string };
  return { ...result, xdr: built.xdr };
}
