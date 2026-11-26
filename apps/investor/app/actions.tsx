'use client';

import { useState } from 'react';
import { performAction, useWallet, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export function InvestorActions({ defaultPool }: { defaultPool: string }) {
  const wallet = useWallet();
  const [pool, setPool] = useState(defaultPool);
  const [tranche, setTranche] = useState('Senior');
  const [amount, setAmount] = useState('100000000000');
  const [requestId, setRequestId] = useState('1');
  const [message, setMessage] = useState('');

  async function run(method: string, args: TxArg[]) {
    try {
      setMessage('building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract: pool, method, args, sign: wallet.sign });
      setMessage(`${method} submitted: ${result.hash ?? 'accepted'}`);
    } catch (error) { setMessage(`error: ${String(error)}`); }
  }

  async function checkKyc() {
    try {
      const address = wallet.address ?? await wallet.connect();
      const response = await fetch(`${API_URL}/kyc/${address}`);
      const data = await response.json() as { status?: string };
      setMessage(response.ok ? `KYC: ${data.status}` : 'No KYC record yet');
    } catch (error) { setMessage(String(error)); }
  }

  const trancheArg = (): TxArg => ({ type: 'symbol', value: tranche });

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label>Pool contract <input value={pool} onChange={(e) => setPool(e.target.value)} style={{ width: '100%' }} /></label>
      <label>Tranche
        <select value={tranche} onChange={(e) => setTranche(e.target.value)}>
          <option value="Senior">senior</option>
          <option value="Junior">junior</option>
        </select>
      </label>
      <label>Amount / shares (7dp units) <input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label>Request ID <input value={requestId} onChange={(e) => setRequestId(e.target.value)} /></label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={() => void checkKyc()}>Check KYC</button>
        <button onClick={() => void run('request_deposit', [
          { type: 'address', value: wallet.address ?? '' }, trancheArg(), { type: 'i128', value: amount },
        ])}>Request deposit</button>
        <button onClick={() => void run('request_withdraw', [
          { type: 'address', value: wallet.address ?? '' }, trancheArg(), { type: 'i128', value: amount },
        ])}>Request withdrawal</button>
        <button onClick={() => void run('cancel_request', [{ type: 'u64', value: requestId }])}>Cancel request</button>
      </div>
      {message && <p style={{ color: '#6b7280', fontSize: 13 }}>{message}</p>}
    </div>
  );
}
