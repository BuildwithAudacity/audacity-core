'use client';

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import {
  apiJson, formatPoolId, fromUnits, toNum, useDemoMode, useWallet,
  type ApiConfig, type ApiEpoch, type ApiFxRate, type ApiHealth,
  type ApiInvoice, type ApiPoolConfig, type ApiPoolRow, type ApiStats, type PoolSummary,
} from '@audacity/ui';

export interface OriginatorState {
  loading: boolean;
  error: string | null;
  activeWallet: string;
  isConnectedWallet: boolean;
  isDemoMode: boolean;
  enterDemo: () => void;
  exitDemo: () => void;
  partnerName: string;
  partnerInitials: string;
  config: ApiConfig | null;
  health: ApiHealth | null;
  fxRate: number;
  fx: ApiFxRate | null;
  pools: PoolSummary[];
  assignedPools: PoolSummary[];
  defaultPool: PoolSummary | null;
  invoices: ApiInvoice[];
  stats: ApiStats | null;
  refresh: () => void;
  silentRefresh: () => void;
}

const OriginatorContext = createContext<OriginatorState | null>(null);

export function OriginatorProvider({ children }: { children: ReactNode }) {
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
  const [pools, setPools] = useState<PoolSummary[]>([]);
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [stats, setStats] = useState<ApiStats | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!hasLoadedRef.current) setLoading(true);
      try {
        const cfg = await apiJson<ApiConfig>('/config');
        const activeOrig = wallet.address || cfg.originator || '';
        const [poolRows, allInvoices, healthRes, fxRes, statsRes] = await Promise.all([
          apiJson<ApiPoolRow[]>('/pools').catch(() => []),
          apiJson<ApiInvoice[]>('/invoices?limit=1000').catch(() => []),
          apiJson<ApiHealth>('/health').catch(() => null),
          apiJson<ApiFxRate>('/fx-rate').catch(() => null),
          activeOrig
            ? apiJson<ApiStats>(`/stats/${encodeURIComponent(activeOrig)}`).catch(() => null)
            : Promise.resolve(null),
        ]);

        const activeSet = new Set<string>(cfg.pools ?? []);
        const filteredRows = poolRows.filter(
          (row) => activeSet.size === 0 || activeSet.has(row.address) || row.address === cfg.defaultPool,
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

        // Scope strictly to the connected wallet's own invoices; only fall back to the
        // sample originator's invoices when no wallet is connected (Preview mode).
        const ownInvoices = activeOrig
          ? allInvoices.filter((inv) => inv.originator === activeOrig)
          : allInvoices;
        const resolvedInvoices = wallet.address ? ownInvoices : (ownInvoices.length > 0 ? ownInvoices : allInvoices);

        if (cancelled) return;
        setConfig(cfg);
        setHealth(healthRes);
        setFx(fxRes);
        setPools(summaries);
        setInvoices(resolvedInvoices);
        setStats(statsRes);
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
    void load();
    return () => { cancelled = true; };
  }, [wallet.address, tick]);

  const isConnectedWallet = Boolean(wallet.address);
  const { isDemoMode, enterDemo, exitDemo } = useDemoMode('audacity-demo-originator', isConnectedWallet);
  const activeWallet = wallet.address ?? (isDemoMode ? (config?.originator || 'GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2') : '');

  // Per-originator pool assignment: when the connected wallet has assigned pools
  // in /config.originatorPoolsByAddress, scope available pools to those assignments.
  const assignedPools = useMemo(() => {
    const assignedIds = wallet.address
      ? (config?.originatorPoolsByAddress?.[wallet.address] ?? [])
      : [];
    if (assignedIds.length === 0) return pools;
    const set = new Set(assignedIds);
    const matched = pools.filter((p) => set.has(p.address));
    return matched.length > 0 ? matched : pools;
  }, [pools, wallet.address, config?.originatorPoolsByAddress]);

  const defaultPool = useMemo(
    () => assignedPools.find((p) => p.address === config?.defaultPool) ?? assignedPools[0] ?? null,
    [assignedPools, config?.defaultPool],
  );
  const fxRate = toNum(fx?.rate, 1444) || 1444;

  // Derive partner name cleanly from seller_ref on invoices if present
  const partnerName = useMemo(() => {
    const ref = invoices.find((i) => i.seller_ref)?.seller_ref;
    return ref && ref.trim() ? ref.trim() : 'Trucki Logistics';
  }, [invoices]);

  const partnerInitials = useMemo(() => {
    const words = partnerName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return partnerName.slice(0, 2).toUpperCase();
  }, [partnerName]);

  const value: OriginatorState = {
    loading,
    error,
    activeWallet,
    isConnectedWallet,
    isDemoMode,
    enterDemo,
    exitDemo,
    partnerName,
    partnerInitials,
    config,
    health,
    fxRate,
    fx,
    pools,
    assignedPools,
    defaultPool,
    invoices,
    stats,
    refresh,
    silentRefresh,
  };

  return (
    <OriginatorContext.Provider value={value}>
      {children}
    </OriginatorContext.Provider>
  );
}

export function useOriginator(): OriginatorState {
  const ctx = useContext(OriginatorContext);
  if (!ctx) throw new Error('useOriginator must be used inside OriginatorProvider');
  return ctx;
}
