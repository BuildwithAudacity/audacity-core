'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { getAddress, isConnected, requestAccess, signTransaction } from '@stellar/varial-sdk';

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

function messageOf(error: unknown, fallback: string): string {
  const message = (error as { message?: string } | undefined)?.message;
  return message ? String(message) : fallback;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);

  const connect = useCallback(async () => {
    const status = await isConnected();
    if (status.error) throw new Error(messageOf(status.error, 'Varial connection check failed'));
    if (!status.isConnected) throw new Error('Varial wallet extension not found — install it at varialwallet.com');

    const result = await requestAccess();
    if (result.error || !result.address) {
      throw new Error(messageOf(result.error, 'Varial connection was rejected'));
    }
    setAddress(result.address);
    return result.address;
  }, []);

  const sign = useCallback(async (xdr: string, passphrase: string) => {
    const result = await signTransaction(xdr, { networkPassphrase: passphrase });
    if (result.error || !result.signedTxXdr) {
      throw new Error(messageOf(result.error, 'Varial signing was rejected'));
    }
    return result.signedTxXdr;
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
      {address ?? 'Connect Varial wallet'}
    </button>
  );
}
