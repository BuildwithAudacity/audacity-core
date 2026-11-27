'use client';

import { useState } from 'react';
import { errorMessage, performAction, PoolSelect, useWallet, type PoolOption, type TxArg } from '@audacity/ui';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export function InvestorActions({ pools }: { pools: PoolOption[] }) {
  const wallet = useWallet();
  const [pool, setPool] = useState(pools[0]?.address ?? '');
  const [tranche, setTranche] = useState('Senior');
  const [amount, setAmount] = useState('100000000000');
  const [requestId, setRequestId] = useState('1');
  const [message, setMessage] = useState('');

  async function run(method: string, args: TxArg[]) {
    try {
      setMessage('Building transaction…');
      const source = wallet.address ?? await wallet.connect();
      const result = await performAction({ apiUrl: API_URL, source, contract: pool, method, args, sign: wallet.sign });
      setMessage(`${method} submitted. Transaction ${result.hash ?? 'accepted'}`);
    } catch (error) { setMessage(`Unable to complete ${method.replace(/_/g, ' ')}. ${errorMessage(error)}`); }
  }

  async function checkKyc() {
    try {
      const address = wallet.address ?? await wallet.connect();
      const response = await fetch(`${API_URL}/kyc/${address}`);
      const data = await response.json() as { status?: string };
      setMessage(response.ok ? `KYC status: ${data.status}` : 'No KYC record for this wallet yet. Ask ops to whitelist it after approval.');
    } catch (error) { setMessage(`Unable to check KYC. ${errorMessage(error)}`); }
  }

  const trancheArg = (): TxArg => ({ type: 'symbol', value: tranche });

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <PoolSelect pools={pools} value={pool} onChange={setPool} />
      <label>Tranche
        <select value={tranche} onChange={(e) => setTranche(e.target.value)}>
          <option value="Senior">Senior</option>
          <option value="Junior">Junior</option>
        </select>
      </label>
      <label>Amount <input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <p style={{ fontSize: 11, color: '#6b7280', margin: 0 }}>Enter USDT in the smallest units: 10,000,000 units = 1 USDT.</p>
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
