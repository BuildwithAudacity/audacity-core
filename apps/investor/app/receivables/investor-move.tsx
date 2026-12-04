'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  IconArrowRight,
  IconClock,
  errorMessage,
  explorerTxUrl,
  fmtMoney,
  fromUnits,
  getReceivablesApiUrl,
  performAction,
  toSmallestUnits,
  txStageButtonLabel,
  useTxProgress,
  useWallet,
} from '@audacity/ui';
import { InvestorShell } from './investor-shell.tsx';
import { useInvestor } from './investor-context.tsx';

export function InvestorMoveView() {
  const searchParams = useSearchParams();
  const initialMode = searchParams.get('mode') === 'out' ? 'out' : 'in';

  const wallet = useWallet();
  const tx = useTxProgress();
  const {
    config,
    selectedPool,
    assetSymbol,
    requests,
    safeShares,
    riskShares,
    balance,
    kyc,
    whitelisted,
    refresh,
  } = useInvestor();

  const [mode, setMode] = useState<'in' | 'out'>(initialMode);
  const [share, setShare] = useState<'safe' | 'risk'>('safe');
  const [amount, setAmount] = useState<number>(5000);
  const [raw, setRaw] = useState<string>('5,000');
  const [submitting, setSubmitting] = useState(false);
  const [txError, setTxError] = useState('');
  const [sent, setSent] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucetMsg, setFaucetMsg] = useState('');

  useEffect(() => {
    setMode(searchParams.get('mode') === 'out' ? 'out' : 'in');
  }, [searchParams]);

  const seniorPrice = selectedPool?.seniorPrice ?? 1;
  const juniorPrice = selectedPool?.juniorPrice ?? 1;
  const price = share === 'safe' ? seniorPrice : juniorPrice;

  // Subtract shares already locked in pending/partial cash-out requests so the contract's
  // `shares - locked >= amount` check never rejects a Max cash-out.
  const lockedSafeShares = requests
    .filter((r) => r.kind === 'withdraw' && r.tranche === 'Senior' && (r.status === 'pending' || r.status === 'partial'))
    .reduce((s, r) => s + Math.max(0, fromUnits(r.amount) - fromUnits(r.filled)), 0);
  const lockedRiskShares = requests
    .filter((r) => r.kind === 'withdraw' && r.tranche === 'Junior' && (r.status === 'pending' || r.status === 'partial'))
    .reduce((s, r) => s + Math.max(0, fromUnits(r.amount) - fromUnits(r.filled)), 0);
  const availableShares = {
    safe: Math.max(0, safeShares - lockedSafeShares),
    risk: Math.max(0, riskShares - lockedRiskShares),
  };
  const held = {
    safe: availableShares.safe * seniorPrice,
    risk: availableShares.risk * juniorPrice,
  };
  const depositCap = fromUnits(selectedPool?.config?.deposit_cap_per_wallet);
  const inv = mode === 'in';
  const max = inv ? balance : held[share];

  let err = '';
  if (amount <= 0) err = 'Enter an amount.';
  else if (inv && amount < 100) err = `The minimum is 100 ${assetSymbol}.`;
  else if (inv && depositCap > 0 && amount > depositCap) {
    err = `This pool caps deposits at ${fmtMoney(depositCap)} ${assetSymbol} per wallet.`;
  } else if (max > 0 && amount > max) {
    err = inv
      ? 'That is more than your wallet balance.'
      : `That is more than your available ${share === 'safe' ? 'safe' : 'riskier'} shares are worth.`;
  } else if (!inv && max <= 0) {
    err = `You do not have any unlocked ${share === 'safe' ? 'safe' : 'riskier'} shares available to cash out.`;
  }

  function setAmt(n: number) {
    const clean = Math.max(0, Math.floor(n * 100) / 100);
    setAmount(clean);
    setRaw(clean.toLocaleString('en-US', { maximumFractionDigits: 2 }));
    setTxError('');
  }

  function onAmountChange(e: React.ChangeEvent<HTMLInputElement>) {
    const cleaned = e.target.value.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const formatted =
      (parts[0] ? Number(parts[0]).toLocaleString('en-US') : '') +
      (parts.length > 1 ? '.' + parts[1].slice(0, 2) : '');
    setAmount(parseFloat(cleaned) || 0);
    setRaw(formatted);
    setTxError('');
  }

  const sharesNum = price > 0 ? amount / price : 0;

  async function handleSend() {
    if (err || !selectedPool) return;
    setSubmitting(true);
    setTxError('');
    try {
      const source = wallet.address ?? await wallet.connect();
      const trancheEnum = share === 'safe' ? 'Senior' : 'Junior';
      const clampedShares = Math.min(sharesNum, availableShares[share]);
      const flooredShareUnits = Math.floor(clampedShares * 1e7);
      const units = inv
        ? toSmallestUnits(amount.toFixed(2))
        : (flooredShareUnits > 0 ? String(flooredShareUnits) : '');
      if (!units) throw new Error('Invalid amount');

      const result = await performAction({
        apiUrl: getReceivablesApiUrl(),
        source,
        contract: selectedPool.address,
        method: inv ? 'request_deposit' : 'request_withdraw',
        args: [
          { type: 'address', value: source },
          { type: 'enum', value: trancheEnum },
          { type: 'i128', value: units },
        ],
        sign: wallet.sign,
      });

      setTxHash(result.hash ?? '');
      setSent(true);
      refresh();
    } catch (e) {
      setTxError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGetTestUsdt() {
    const poolAsset = selectedPool?.asset || config?.poolAsset || '';
    if (!poolAsset) {
      setTxError('Pool asset address is not configured.');
      return;
    }
    setFaucetBusy(true);
    setTxError('');
    setFaucetMsg('Preparing your test wallet…');
    try {
      const apiUrl = getReceivablesApiUrl();
      const source = wallet.address ?? await wallet.connect();

      const funded = await fetch(`${apiUrl}/faucet/fund`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: source }),
      });
      if (!funded.ok) {
        const body = await funded.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? `Funding failed (${funded.status})`);
      }

      setFaucetMsg(`Approve the trustline in Varial to receive test ${assetSymbol}…`);
      const built = await fetch(`${apiUrl}/tx/build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          source,
          contract: poolAsset,
          method: 'trust',
          args: [{ type: 'address', value: source }],
        }),
      });
      const builtJson = await built.json() as { xdr?: string; networkPassphrase?: string; error?: string };
      if (!built.ok || !builtJson.xdr || !builtJson.networkPassphrase) {
        throw new Error(builtJson.error ?? 'Could not build trustline transaction');
      }
      const signed = await wallet.sign(builtJson.xdr, builtJson.networkPassphrase);
      const submitted = await fetch(`${apiUrl}/tx/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-source': source },
        body: JSON.stringify({ signedXdr: signed }),
      });
      if (!submitted.ok) {
        const subErr = await submitted.json().catch(() => ({})) as { error?: string };
        throw new Error(subErr.error ?? 'Trustline transaction failed');
      }

      setFaucetMsg(`Minting 5,000 test ${assetSymbol}…`);
      const mint = await fetch(`${apiUrl}/faucet/mint`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: source, asset: poolAsset }),
      });
      const mintJson = await mint.json().catch(() => ({})) as { minted?: boolean; error?: string };
      if (!mint.ok) throw new Error(mintJson.error ?? `Mint failed (${mint.status})`);
      setFaucetMsg(
        mintJson.minted
          ? `5,000 test ${assetSymbol} added to your wallet. Identity check and wallet approval are still required to invest.`
          : `This wallet already received its test ${assetSymbol} grant.`,
      );
      refresh();
    } catch (e) {
      setFaucetMsg('');
      setTxError(`Unable to get test ${assetSymbol}. ${errorMessage(e)}`);
    } finally {
      setFaucetBusy(false);
    }
  }

  const kycPassed = kyc?.status === 'passed';
  const activeAsset = selectedPool?.asset || config?.poolAsset || '';
  const isFaucetPool = Boolean(
    activeAsset && (activeAsset === config?.poolAsset || activeAsset === config?.secondTestAsset),
  );

  return (
    <InvestorShell active="move" maxWidth={1080}>
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="au-label freight">{selectedPool?.name ?? 'Loading pool…'}</span>
        <h1 className="au-h1">Invest or cash out</h1>
      </div>

      {!sent ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start' }}>
          <div style={{ flex: '3 1 480px', minWidth: 0, display: 'grid', gap: 28 }}>
            <div className="au-seg" style={{ width: 'max-content' }}>
              <button type="button" className={inv ? 'on' : ''} onClick={() => { setMode('in'); setTxError(''); }}>
                Invest
              </button>
              <button type="button" className={!inv ? 'on' : ''} onClick={() => { setMode('out'); setTxError(''); }}>
                Cash out
              </button>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <span className="au-label plain" style={{ color: 'var(--ink-2)' }}>Which share?</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setShare('safe')}
                  aria-pressed={share === 'safe'}
                  style={{
                    display: 'grid',
                    gap: 8,
                    textAlign: 'left',
                    padding: 20,
                    border: `1px solid ${share === 'safe' ? '#0C52FF' : '#E4E7EE'}`,
                    background: share === 'safe' ? '#EEF2FD' : '#FFFFFF',
                    borderRadius: 8,
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontWeight: 600, fontSize: 16 }}>Safe share</span>
                    <span className="au-chip positive">Paid first</span>
                  </span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
                    Paid back before anyone else. Steadier growth.
                  </span>
                  <span style={{ font: '500 12px/16px var(--font-data)', color: 'var(--ink-2)' }}>
                    {inv
                      ? `Price today ${seniorPrice.toFixed(4)} ${assetSymbol}`
                      : `You hold ${fmtMoney(held.safe)} ${assetSymbol}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShare('risk')}
                  aria-pressed={share === 'risk'}
                  style={{
                    display: 'grid',
                    gap: 8,
                    textAlign: 'left',
                    padding: 20,
                    border: `1px solid ${share === 'risk' ? '#0C52FF' : '#E4E7EE'}`,
                    background: share === 'risk' ? '#EEF2FD' : '#FFFFFF',
                    borderRadius: 8,
                    font: 'inherit',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontWeight: 600, fontSize: 16 }}>Riskier share</span>
                    <span className="au-chip warning">Takes losses first</span>
                  </span>
                  <span style={{ fontSize: 13, lineHeight: '18px', color: 'var(--ink-3)' }}>
                    Can earn more, but absorbs losses first if an invoice isn’t repaid.
                  </span>
                  <span style={{ font: '500 12px/16px var(--font-data)', color: 'var(--ink-2)' }}>
                    {inv
                      ? `Price today ${juniorPrice.toFixed(4)} ${assetSymbol}`
                      : `You hold ${fmtMoney(held.risk)} ${assetSymbol}`}
                  </span>
                </button>
              </div>
            </div>

            <div className={`au-field ${err ? 'error' : ''}`}>
              <label htmlFor="amt" className="au-label plain" style={{ color: 'var(--ink-2)' }}>
                {inv ? 'How much do you want to invest?' : 'How much do you want to cash out?'}
              </label>
              <div className="au-input au-amount">
                <input
                  id="amt"
                  className="num"
                  value={raw}
                  onChange={onAmountChange}
                  inputMode="decimal"
                  autoComplete="off"
                />
                <span className="au-token">
                  <i>{assetSymbol === 'USDT' ? '₮' : '$'}</i>{assetSymbol}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div className="au-quick">
                  <button type="button" onClick={() => setAmt(1000)}>1,000</button>
                  <button type="button" onClick={() => setAmt(5000)}>5,000</button>
                  <button type="button" onClick={() => setAmt(max)}>Max</button>
                </div>
                <span className="data" style={{ color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span>{inv ? `Wallet balance ${fmtMoney(balance)}` : `Worth ${fmtMoney(max)} now`}</span>
                  {inv && balance < 100 && isFaucetPool && (
                    <button
                      type="button"
                      className="au-btn ghost sm"
                      disabled={faucetBusy}
                      onClick={() => void handleGetTestUsdt()}
                      style={{ height: 24, padding: '0 8px', fontSize: 12 }}
                    >
                      {faucetBusy ? 'Working…' : `Get 5,000 test ${assetSymbol}`}
                    </button>
                  )}
                </span>
              </div>
              <span className="help">
                {err || (inv
                  ? `Minimum 100 ${assetSymbol}.`
                  : 'Cash-outs are paid from money the pool has free, oldest requests first.')}
              </span>
            </div>

            {faucetMsg && (
              <div className="au-banner positive">
                <span>{faucetMsg}</span>
              </div>
            )}

            <div className="au-banner">
              <IconClock />
              <span>
                {inv
                  ? `Your ${assetSymbol} leaves your wallet now and joins the pool when our team closes the current round. Until then you can cancel.`
                  : share === 'risk'
                    ? 'Your cash-out is paid when our team closes the current round, as long as the pool has free cash and the riskier share cushion stays above its minimum.'
                    : 'Your cash-out is paid when our team closes the current round, as long as the pool has enough money free. If not, it waits for the next round.'}
              </span>
            </div>

            {txError && (
              <div className="au-banner negative">
                <span>{txError}</span>
              </div>
            )}

            <div>
              <button
                type="button"
                className="au-btn primary"
                disabled={Boolean(err) || submitting || !selectedPool}
                onClick={() => void handleSend()}
              >
                {submitting
                  ? txStageButtonLabel(tx?.stage, 'Preparing…')
                  : inv
                    ? 'Send investment request'
                    : 'Send cash-out request'}{' '}
                <span className="ic">
                  <IconArrowRight />
                </span>
              </button>
            </div>
          </div>

          <div className="au-card quiet" style={{ flex: '2 1 300px', display: 'grid', gap: 16 }}>
            <div className="au-stat">
              <span className="au-label">{inv ? 'You invest' : 'You cash out'}</span>
              <div className="v lg">
                {fmtMoney(amount)}
                <small>{assetSymbol}</small>
              </div>
            </div>
            <div style={{ display: 'grid' }}>
              <div className="au-kv">
                <span>Share</span>
                <span>{share === 'safe' ? 'Safe share' : 'Riskier share'}</span>
              </div>
              <div className="au-kv">
                <span>Today’s price</span>
                <span>{price.toFixed(4)} {assetSymbol}</span>
              </div>
              <div className="au-kv">
                <span>{inv ? 'Shares you’d get' : 'Shares you’d hand back'}</span>
                <span>About {Math.floor(sharesNum).toLocaleString('en-US')}</span>
              </div>
              <div className="au-kv" style={{ borderBottom: 0 }}>
                <span>Identity check</span>
                <span style={{ color: kycPassed ? 'var(--positive)' : 'var(--warning)' }}>
                  {kycPassed
                    ? (whitelisted === false ? 'Passed · wallet pending' : 'Passed')
                    : (kyc?.status ?? 'Not checked')}
                </span>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: 12, lineHeight: '16px', color: 'var(--ink-3)' }}>
              The final number of shares uses the price when the round closes, which can differ from today’s.
            </p>
          </div>
        </div>
      ) : (
        <div className="au-card" style={{ display: 'grid', gap: 24, justifyItems: 'start', maxWidth: 640, padding: 40 }}>
          <span
            style={{
              width: 56,
              height: 56,
              display: 'grid',
              placeItems: 'center',
              background: 'var(--brand-tint)',
              color: 'var(--brand)',
            }}
          >
            <IconClock size="s32" />
          </span>
          <div className="au-stat">
            <span className="au-label">Request sent</span>
            <div className="v lg">
              {fmtMoney(amount)}
              <small>{assetSymbol}</small>
            </div>
            <span className="sub" style={{ maxWidth: 460 }}>
              {inv
                ? 'Your investment will join the pool when the current round closes. You can cancel it until then from Activity.'
                : 'Your cash-out will be paid to your wallet when the current round closes, if the pool has enough money free.'}
            </span>
          </div>
          {txHash && (
            <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
              View transaction on Stellar Expert ({txHash.slice(0, 10)}…)
            </a>
          )}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link href="/activity" className="au-btn primary">
              See your requests{' '}
              <span className="ic">
                <IconArrowRight />
              </span>
            </Link>
            <button
              type="button"
              className="au-btn ghost"
              onClick={() => { setSent(false); setTxHash(''); }}
            >
              Make another request
            </button>
          </div>
        </div>
      )}
    </InvestorShell>
  );
}
