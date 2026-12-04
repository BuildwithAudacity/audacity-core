'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import {
  apiJson, authedApiJson, errorMessage, formatPoolId, fromUnits, toNum, useDemoMode, useWallet,
  type ApiConfig, type ApiEpoch, type ApiFxRate, type ApiHealth,
  type ApiInvoice, type ApiKycRecord, type ApiOpsSettings, type ApiPoolConfig, type ApiPoolRow,
  type ApiRequest, type PoolSummary,
} from '@audacity/ui';

export interface AdminState {
  loading: boolean;
  error: string | null;
  activeWallet: string;
  isConnectedWallet: boolean;
  isDemoMode: boolean;
  enterDemo: () => void;
  exitDemo: () => void;
  config: ApiConfig | null;
  health: ApiHealth | null;
  fxRate: number;
  fx: ApiFxRate | null;
  fxPaused: boolean;
  fxBusy: boolean;
  fxErr: string;
  setFxPaused: (v: boolean) => Promise<void>;
  pools: PoolSummary[];
  selectedPoolAddress: string;
  setSelectedPoolAddress: (addr: string) => void;
  selectedPool: PoolSummary | null;
  invoices: ApiInvoice[];
  requests: ApiRequest[];
  epochs: ApiEpoch[];
  kycRows: ApiKycRecord[];
  whitelistMap: Record<string, boolean>;
  refresh: () => void;
  silentRefresh: () => void;
}

const AdminContext = createContext<AdminState | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const pathname = usePathname();
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const lastPathRef = useRef(pathname);
  const lastFocusRefreshRef = useRef(0);
  const followUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [config, setConfig] = useState<ApiConfig | null>(null);
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [fx, setFx] = useState<ApiFxRate | null>(null);
  const [fxPaused, setFxPausedState] = useState(false);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxErr, setFxErr] = useState('');
  const [pools, setPools] = useState<PoolSummary[]>([]);
  const [selectedPoolAddress, setSelectedPoolAddress] = useState('');
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [requests, setRequests] = useState<ApiRequest[]>([]);
  const [epochs, setEpochs] = useState<ApiEpoch[]>([]);
  const [kycRows, setKycRows] = useState<ApiKycRecord[]>([]);
  const [whitelistMap, setWhitelistMap] = useState<Record<string, boolean>>({});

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

  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname;
      setTick((n) => n + 1);
    }
  }, [pathname]);

  const setFxPaused = useCallback(async (next: boolean) => {
    setFxBusy(true);
    setFxErr('');
    try {
      const updated = await authedApiJson<ApiOpsSettings>('/ops/settings', wallet, {
        method: 'POST',
        body: JSON.stringify({ fxPaused: next }),
      });
      setFxPausedState(Boolean(updated.fxPaused));
    } catch (e) {
      setFxErr(errorMessage(e));
    } finally {
      setFxBusy(false);
    }
  }, [wallet]);

  useEffect(() => {
    let cancelled = false;
    async function loadBase() {
      if (!hasLoadedRef.current) setLoading(true);
      try {
        const cfg = await apiJson<ApiConfig>('/config');
        const [poolRows, allInvoices, healthRes, fxRes, kycList, opsRes] = await Promise.all([
          apiJson<ApiPoolRow[]>('/pools').catch(() => []),
          apiJson<ApiInvoice[]>('/invoices?limit=1000').catch(() => []),
          apiJson<ApiHealth>('/health').catch(() => null),
          apiJson<ApiFxRate>('/fx-rate').catch(() => null),
          apiJson<ApiKycRecord[]>('/kyc').catch(() => []),
          apiJson<ApiOpsSettings>('/ops/settings').catch(() => ({ fxPaused: false })),
        ]);

        const activeSet = new Set<string>(cfg.pools ?? []);
        const filteredRows = poolRows.filter(
          (r) => activeSet.size === 0 || activeSet.has(r.address) || r.address === cfg.defaultPool,
        );

        const summaries: PoolSummary[] = await Promise.all(
          filteredRows.map(async (row) => {
            const [pCfg, pEpochs] = await Promise.all([
              apiJson<ApiPoolConfig>(`/pool-config?pool=${encodeURIComponent(row.address)}`).catch(() => ({} as ApiPoolConfig)),
              apiJson<ApiEpoch[]>(`/epochs?pool=${encodeURIComponent(row.address)}`).catch(() => []),
            ]);
            const latest = pEpochs[0] ?? null;
            const rawId = String(pCfg.id ?? (row.config_json?.id as string | undefined) ?? '');
            return {
              address: row.address,
              id: rawId,
              name: formatPoolId(rawId, row.address),
              asset: row.asset,
              originator: row.originator || String(pCfg.originator ?? cfg.originator ?? ''),
              value: latest ? fromUnits(latest.pool_value) : 0,
              seniorPrice: latest ? (fromUnits(latest.senior_price) || 1) : 1,
              juniorPrice: latest ? (fromUnits(latest.junior_price) || 1) : 1,
              seniorValue: latest ? fromUnits(latest.senior_value) : 0,
              juniorValue: latest ? fromUnits(latest.junior_value) : 0,
              cash: latest ? fromUnits(latest.cash) : 0,
              cycleDays: toNum(pCfg.cycle_days, 30) || 30,
              paused: Boolean(pCfg.paused),
              config: pCfg,
              epochs: pEpochs,
              lastEpoch: latest,
            };
          }),
        );

        summaries.sort((a, b) => {
          if (a.address === cfg.defaultPool) return -1;
          if (b.address === cfg.defaultPool) return 1;
          return 0;
        });

        if (cancelled) return;
        setConfig(cfg);
        setHealth(healthRes);
        const persistedPaused = Boolean(opsRes?.fxPaused);
        setFxPausedState(persistedPaused);
        if (!persistedPaused && fxRes) setFx(fxRes);
        setPools(summaries);
        setInvoices(allInvoices);
        setKycRows(kycList);
        setSelectedPoolAddress((prev) => {
          if (prev && summaries.some((p) => p.address === prev)) return prev;
          return cfg.defaultPool && summaries.some((p) => p.address === cfg.defaultPool)
            ? cfg.defaultPool
            : (summaries[0]?.address ?? '');
        });
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) {
          hasLoadedRef.current = true;
          setLoading(false);
        }
      }
    }
    void loadBase();
    return () => { cancelled = true; };
  }, [tick, fxPaused]);

  // Load selected-pool requests, epochs, and per-wallet whitelist flags
  useEffect(() => {
    let cancelled = false;
    if (!selectedPoolAddress) return;
    async function loadPoolSpecific() {
      const [reqRes, epRes] = await Promise.all([
        apiJson<ApiRequest[]>(`/requests?pool=${encodeURIComponent(selectedPoolAddress)}`).catch(() => []),
        apiJson<ApiEpoch[]>(`/epochs?pool=${encodeURIComponent(selectedPoolAddress)}`).catch(() => []),
      ]);
      const wlEntries = await Promise.all(
        kycRows.map(async (row) => {
          const r = await apiJson<{ allowed?: boolean }>(
            `/whitelist?pool=${encodeURIComponent(selectedPoolAddress)}&wallet=${encodeURIComponent(row.wallet)}`,
          ).catch(() => ({ allowed: false }));
          return [row.wallet, Boolean(r.allowed)] as const;
        }),
      );
      if (cancelled) return;
      setRequests(reqRes);
      setEpochs(epRes);
      setWhitelistMap(Object.fromEntries(wlEntries));
    }
    void loadPoolSpecific();
    return () => { cancelled = true; };
  }, [selectedPoolAddress, kycRows, tick]);

  const selectedPool = useMemo(
    () => pools.find((p) => p.address === selectedPoolAddress) ?? pools[0] ?? null,
    [pools, selectedPoolAddress],
  );
  const isConnectedWallet = Boolean(wallet.address);
  const { isDemoMode, enterDemo, exitDemo } = useDemoMode('audacity-demo-admin', isConnectedWallet);
  const activeWallet = wallet.address ?? (isDemoMode ? (config?.ops ?? '') : '');
  const fxRate = toNum(fx?.rate, 1444) || 1444;

  const value: AdminState = {
    loading,
    error,
    activeWallet,
    isConnectedWallet,
    isDemoMode,
    enterDemo,
    exitDemo,
    config,
    health,
    fxRate,
    fx,
    fxPaused,
    fxBusy,
    fxErr,
    setFxPaused,
    pools,
    selectedPoolAddress,
    setSelectedPoolAddress,
    selectedPool,
    invoices,
    requests,
    epochs,
    kycRows,
    whitelistMap,
    refresh,
    silentRefresh,
  };

  return (
    <AdminContext.Provider value={value}>
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin(): AdminState {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside AdminProvider');
  return ctx;
}
