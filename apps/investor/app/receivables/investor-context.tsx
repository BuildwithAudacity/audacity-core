'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  apiJson, formatPoolId, fromUnits, isFundedStatus, toNum, useDemoMode, useWallet,
  type ApiConfig, type ApiEpoch, type ApiEpochStatus, type ApiFxRate, type ApiHealth,
  type ApiInvoice, type ApiKycRecord, type ApiPoolConfig, type ApiPoolRow,
  type ApiPosition, type ApiRequest, type ApiStats, type ApiVault, type PoolSummary,
} from '@audacity/ui';

// Testnet reference investor wallet (used for read-only live preview until user connects Varial).
export const DEMO_TESTNET_INVESTOR = 'GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF';

export interface PoolWithPosition extends PoolSummary {
  safeShares: number;
  riskShares: number;
  safeValue: number;
  riskValue: number;
  hasPosition: boolean;
  invoiceCounts: { total: number; funded: number; repaid: number; late: number; defaulted: number };
}

export interface InvestorState {
  loading: boolean;
  error: string | null;
  activeWallet: string;
  isConnectedWallet: boolean;
  isDemoMode: boolean;
  enterDemo: () => void;
  exitDemo: () => void;
  config: ApiConfig | null;
  health: ApiHealth | null;
  fx: ApiFxRate | null;
  pools: PoolWithPosition[];
  selectedPoolAddress: string;
  setSelectedPoolAddress: (addr: string) => void;
  selectedPool: PoolWithPosition | null;
  assetSymbol: string;
  positions: ApiPosition[];
  requests: ApiRequest[];
  epochs: ApiEpoch[];
  epochStatus: ApiEpochStatus | null;
  vaults: ApiVault[];
  invoices: ApiInvoice[];
  stats: ApiStats | null;
  kyc: ApiKycRecord | null;
  whitelisted: boolean | null;
  balance: number;
  safeShares: number;
  riskShares: number;
  safeValue: number;
  riskValue: number;
  portfolioValue: number;
  invested: number;
  refresh: () => void;
  silentRefresh: () => void;
}

const InvestorContext = createContext<InvestorState | null>(null);

export function InvestorProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryPool = searchParams.get('pool') ?? '';

  const [selectedPoolAddress, setSelectedPoolAddressState] = useState<string>(queryPool);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const lastDetailKeyRef = useRef('');
  const lastPathRef = useRef(pathname);
  const lastFocusRefreshRef = useRef(0);
  const followUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [config, setConfig] = useState<ApiConfig | null>(null);
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [fx, setFx] = useState<ApiFxRate | null>(null);
  const [pools, setPools] = useState<PoolWithPosition[]>([]);
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [stats, setStats] = useState<ApiStats | null>(null);
  const [kyc, setKyc] = useState<ApiKycRecord | null>(null);
  const [balance, setBalance] = useState(0);

  // Per-selected-pool state
  const [positions, setPositions] = useState<ApiPosition[]>([]);
  const [requests, setRequests] = useState<ApiRequest[]>([]);
  const [epochs, setEpochs] = useState<ApiEpoch[]>([]);
  const [epochStatus, setEpochStatus] = useState<ApiEpochStatus | null>(null);
  const [vaults, setVaults] = useState<ApiVault[]>([]);
  const [whitelisted, setWhitelisted] = useState<boolean | null>(null);

  const isConnectedWallet = Boolean(wallet.address);
  const { isDemoMode, enterDemo, exitDemo } = useDemoMode('audacity-demo-investor', isConnectedWallet);
  const activeWallet = wallet.address ?? (isDemoMode ? DEMO_TESTNET_INVESTOR : '');

  useEffect(() => {
    if (queryPool) {
      setSelectedPoolAddressState(queryPool);
    }
  }, [queryPool]);

  const setSelectedPoolAddress = useCallback((addr: string) => {
    setSelectedPoolAddressState(addr);
  }, []);

  const silentRefresh = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  const refresh = useCallback(() => {
    setTick((n) => n + 1);
    if (followUpTimerRef.current) clearTimeout(followUpTimerRef.current);
    followUpTimerRef.current = setTimeout(() => {
      setTick((n) => n + 1);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (followUpTimerRef.current) clearTimeout(followUpTimerRef.current);
    };
  }, []);

  // Silently refresh when returning to this browser tab (throttled to 3s)
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 3000) return;
      lastFocusRefreshRef.current = now;
      setTick((n) => n + 1);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  // Silently refresh data on client-side tab navigation (e.g. Invest → Activity)
  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname;
      setTick((n) => n + 1);
    }
  }, [pathname]);

  // Load global config, pools, invoices, health, KYC, and per-pool summaries/positions
  useEffect(() => {
    let cancelled = false;
    async function loadBase() {
      if (!hasLoadedRef.current) setLoading(true);
      try {
        const cfg = await apiJson<ApiConfig>('/config');
        const [poolRows, allInvoices, healthRes, fxRes, kycRes, statsRes, balRes] = await Promise.all([
          apiJson<ApiPoolRow[]>('/pools').catch(() => []),
          apiJson<ApiInvoice[]>('/invoices?limit=1000').catch(() => []),
          apiJson<ApiHealth>('/health').catch(() => null),
          apiJson<ApiFxRate>('/fx-rate').catch(() => null),
          activeWallet ? apiJson<ApiKycRecord>(`/kyc/${encodeURIComponent(activeWallet)}`).catch(() => null) : Promise.resolve(null),
          cfg.originator ? apiJson<ApiStats>(`/stats/${encodeURIComponent(cfg.originator)}`).catch(() => null) : Promise.resolve(null),
          activeWallet && cfg.poolAsset
            ? apiJson<{ balance?: string }>(`/balance?wallet=${encodeURIComponent(activeWallet)}&asset=${encodeURIComponent(cfg.poolAsset)}`).catch(() => ({ balance: '0' }))
            : Promise.resolve({ balance: '0' }),
        ]);

        const activeSet = new Set<string>(cfg.pools ?? []);
        const activeRows = poolRows.filter(
          (row) => activeSet.size === 0 || activeSet.has(row.address) || row.address === cfg.defaultPool,
        );

        const enriched = await Promise.all(
          activeRows.map(async (row): Promise<PoolWithPosition> => {
            const [pCfg, pEpochs, pPos] = await Promise.all([
              apiJson<ApiPoolConfig>(`/pool-config?pool=${encodeURIComponent(row.address)}`).catch(() => ({} as ApiPoolConfig)),
              apiJson<ApiEpoch[]>(`/epochs?pool=${encodeURIComponent(row.address)}`).catch(() => []),
              activeWallet
                ? apiJson<ApiPosition[]>(`/positions?pool=${encodeURIComponent(row.address)}&wallet=${encodeURIComponent(activeWallet)}`).catch(() => [])
                : Promise.resolve([]),
            ]);
            const latest = pEpochs[0] ?? null;
            const rawId = String(pCfg.id ?? (row.config_json?.id as string | undefined) ?? '');
            const seniorPrice = latest ? (fromUnits(latest.senior_price) || 1) : 1;
            const juniorPrice = latest ? (fromUnits(latest.junior_price) || 1) : 1;
            const safeShares = pPos.filter((p) => p.tranche === 'Senior').reduce((s, p) => s + fromUnits(p.shares), 0);
            const riskShares = pPos.filter((p) => p.tranche === 'Junior').reduce((s, p) => s + fromUnits(p.shares), 0);

            const poolInvoices = allInvoices.filter((inv) => inv.pool === row.address);
            const invoiceCounts = {
              total: poolInvoices.length,
              funded: poolInvoices.filter((i) => isFundedStatus(i.status)).length,
              repaid: poolInvoices.filter((i) => i.status === 'Repaid').length,
              late: poolInvoices.filter((i) => i.status === 'Late').length,
              defaulted: poolInvoices.filter((i) => i.status === 'Defaulted').length,
            };

            return {
              address: row.address,
              id: rawId,
              name: formatPoolId(rawId, row.address),
              asset: row.asset,
              originator: row.originator || String(pCfg.originator ?? cfg.originator ?? ''),
              value: latest ? fromUnits(latest.pool_value) : 0,
              seniorPrice,
              juniorPrice,
              seniorValue: latest ? fromUnits(latest.senior_value) : 0,
              juniorValue: latest ? fromUnits(latest.junior_value) : 0,
              cash: latest ? fromUnits(latest.cash) : 0,
              cycleDays: toNum(pCfg.cycle_days, 30) || 30,
              paused: Boolean(pCfg.paused),
              config: pCfg,
              epochs: pEpochs,
              lastEpoch: latest,
              safeShares,
              riskShares,
              safeValue: safeShares * seniorPrice,
              riskValue: riskShares * juniorPrice,
              hasPosition: safeShares > 0 || riskShares > 0,
              invoiceCounts,
            };
          }),
        );

        // Sort so defaultPool comes first
        enriched.sort((a, b) => {
          if (a.address === cfg.defaultPool) return -1;
          if (b.address === cfg.defaultPool) return 1;
          return 0;
        });

        if (cancelled) return;
        setConfig(cfg);
        setHealth(healthRes);
        setFx(fxRes);
        setKyc(kycRes);
        setStats(statsRes);
        setInvoices(allInvoices);
        setPools(enriched);
        setBalance(fromUnits(balRes?.balance));
        setSelectedPoolAddressState((prev) => {
          if (prev && enriched.some((p) => p.address === prev)) return prev;
          return cfg.defaultPool && enriched.some((p) => p.address === cfg.defaultPool)
            ? cfg.defaultPool
            : (enriched[0]?.address ?? '');
        });
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) {
          hasLoadedRef.current = true;
          setLoading(false);
        }
      }
    }
    void loadBase();
    return () => { cancelled = true; };
  }, [activeWallet, tick]);

  // Load selected-pool details (requests, vaults, epoch-status, whitelist, positions)
  useEffect(() => {
    let cancelled = false;
    if (!selectedPoolAddress) return;
    async function loadPoolDetail() {
      const detailKey = `${selectedPoolAddress}:${activeWallet}`;
      if (lastDetailKeyRef.current !== detailKey) setDetailLoading(true);
      try {
        const [posRes, reqRes, epRes, statusRes, vaultRes, wlRes] = await Promise.all([
          activeWallet
            ? apiJson<ApiPosition[]>(`/positions?pool=${encodeURIComponent(selectedPoolAddress)}&wallet=${encodeURIComponent(activeWallet)}`).catch(() => [])
            : Promise.resolve([]),
          activeWallet
            ? apiJson<ApiRequest[]>(`/requests?pool=${encodeURIComponent(selectedPoolAddress)}&wallet=${encodeURIComponent(activeWallet)}`).catch(() => [])
            : Promise.resolve([]),
          apiJson<ApiEpoch[]>(`/epochs?pool=${encodeURIComponent(selectedPoolAddress)}`).catch(() => []),
          apiJson<ApiEpochStatus>(`/epoch-status?pool=${encodeURIComponent(selectedPoolAddress)}`).catch(() => null),
          apiJson<ApiVault[]>(`/vaults?pool=${encodeURIComponent(selectedPoolAddress)}`).catch(() => []),
          activeWallet
            ? apiJson<{ allowed?: boolean }>(`/whitelist?pool=${encodeURIComponent(selectedPoolAddress)}&wallet=${encodeURIComponent(activeWallet)}`).catch(() => ({ allowed: false }))
            : Promise.resolve({ allowed: false }),
        ]);
        if (cancelled) return;
        setPositions(posRes);
        setRequests(reqRes);
        setEpochs(epRes);
        setEpochStatus(statusRes);
        setVaults(vaultRes);
        setWhitelisted(Boolean(wlRes?.allowed));
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) {
          lastDetailKeyRef.current = `${selectedPoolAddress}:${activeWallet}`;
          setDetailLoading(false);
        }
      }
    }
    void loadPoolDetail();
    return () => { cancelled = true; };
  }, [selectedPoolAddress, activeWallet, tick]);

  const selectedPool = useMemo(
    () => pools.find((p) => p.address === selectedPoolAddress) ?? pools[0] ?? null,
    [pools, selectedPoolAddress],
  );
  const selectedPoolAsset = selectedPool?.asset || config?.poolAsset || '';
  const assetSymbol =
    selectedPoolAsset && config?.secondTestAsset && selectedPoolAsset === config.secondTestAsset
      ? 'TESTUSD'
      : 'USDT';

  // Keep wallet token balance synced to the selected pool's asset (e.g. Pool 1 vs Pool 2)
  useEffect(() => {
    let cancelled = false;
    if (!activeWallet || !selectedPoolAsset) {
      setBalance(0);
      return;
    }
    apiJson<{ balance?: string }>(
      `/balance?wallet=${encodeURIComponent(activeWallet)}&asset=${encodeURIComponent(selectedPoolAsset)}`,
    )
      .then((res) => {
        if (!cancelled) setBalance(fromUnits(res?.balance));
      })
      .catch(() => {
        if (!cancelled) setBalance(0);
      });
    return () => { cancelled = true; };
  }, [activeWallet, selectedPoolAsset, tick]);

  const safeShares = useMemo(
    () => positions.filter((p) => p.tranche === 'Senior').reduce((s, p) => s + fromUnits(p.shares), 0),
    [positions],
  );
  const riskShares = useMemo(
    () => positions.filter((p) => p.tranche === 'Junior').reduce((s, p) => s + fromUnits(p.shares), 0),
    [positions],
  );

  const seniorPrice = selectedPool?.seniorPrice ?? 1;
  const juniorPrice = selectedPool?.juniorPrice ?? 1;
  const safeValue = safeShares * seniorPrice;
  const riskValue = riskShares * juniorPrice;
  const portfolioValue = safeValue + riskValue;
  // Principal baseline (shares at opening price 1.0000)
  const invested = safeShares + riskShares;

  const value: InvestorState = {
    loading: loading || detailLoading,
    error,
    activeWallet,
    isConnectedWallet,
    isDemoMode,
    enterDemo,
    exitDemo,
    config,
    health,
    fx,
    pools,
    selectedPoolAddress,
    setSelectedPoolAddress,
    selectedPool,
    assetSymbol,
    positions,
    requests,
    epochs,
    epochStatus,
    vaults,
    invoices,
    stats,
    kyc,
    whitelisted,
    balance,
    safeShares,
    riskShares,
    safeValue,
    riskValue,
    portfolioValue,
    invested,
    refresh,
    silentRefresh,
  };

  return (
    <InvestorContext.Provider value={value}>
      {children}
    </InvestorContext.Provider>
  );
}

export function useInvestor(): InvestorState {
  const ctx = useContext(InvestorContext);
  if (!ctx) throw new Error('useInvestor must be used inside InvestorProvider');
  return ctx;
}
