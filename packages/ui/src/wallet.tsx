'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

interface FreighterApi {
  getAddress(): Promise<{ address: string }>;
  signTransaction(xdr: string, options: { networkPassphrase: string }): Promise<{ signedTransaction: string }>;
}

declare global {
  interface Window { freighter?: FreighterApi }
}

interface WalletState {
  address: string | null;
  connect: () => Promise<string>;
  sign: (xdr: string, passphrase: string) => Promise<string>;
}

const WalletContext = createContext<WalletState>({
  address: null,
  connect: async () => { throw new Error('WalletProvider missing'); },
  sign: async () => { throw new Error('WalletProvider missing'); },
});

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);

  const connect = useCallback(async () => {
    if (!window.freighter) throw new Error('Freighter wallet extension not found');
    const result = await window.freighter.getAddress();
    setAddress(result.address);
    return result.address;
  }, []);

  const sign = useCallback(async (xdr: string, passphrase: string) => {
    if (!window.freighter) throw new Error('Freighter wallet extension not found');
    const result = await window.freighter.signTransaction(xdr, { networkPassphrase: passphrase });
    return result.signedTransaction;
  }, []);

  return <WalletContext.Provider value={{ address, connect, sign }}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  return useContext(WalletContext);
}

export function WalletButton() {
  const { address, connect } = useWallet();
  return (
    <button onClick={() => void connect().catch((e) => alert(String(e)))}>
      {address ?? 'Connect wallet'}
    </button>
  );
}
