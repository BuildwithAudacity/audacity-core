'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  disconnect, getAddress, isConnected, requestAccess, signMessage as varialSignMessage, signTransaction, WatchWalletChanges,
} from '@stellar/varial-sdk';
import { errorMessage } from './actions.ts';
import { Button } from './button.tsx';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from './components/ui/dropdown-menu.tsx';

interface WalletState {
  address: string | null;
  connect: () => Promise<string>;
  switchAccount: () => Promise<string>;
  disconnectWallet: () => Promise<void>;
  sign: (xdr: string, passphrase: string) => Promise<string>;
  signMessage: (message: string, addressOverride?: string) => Promise<string>;
}

const WalletContext = createContext<WalletState>({
  address: null,
  connect: async () => { throw new Error('WalletProvider missing'); },
  switchAccount: async () => { throw new Error('WalletProvider missing'); },
  disconnectWallet: async () => { throw new Error('WalletProvider missing'); },
  sign: async () => { throw new Error('WalletProvider missing'); },
  signMessage: async () => { throw new Error('WalletProvider missing'); },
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

  // Disconnect drops the site's grant so Varial asks again; the popup lets the
  // user pick a different account. A change made inside Varial is picked up by
  // the watcher below.
  const switchAccount = useCallback(async () => {
    const result = await disconnect();
    if (result.error) throw new Error(messageOf(result.error, 'Varial disconnect failed'));
    setAddress(null);
    const access = await requestAccess();
    if (access.error || !access.address) {
      throw new Error(messageOf(access.error, 'No account selected in Varial'));
    }
    setAddress(access.address);
    return access.address;
  }, []);

  useEffect(() => {
    let watcher: WatchWalletChanges | undefined;
    try {
      watcher = new WatchWalletChanges();
      watcher.watch(({ address: next, error }) => {
        if (!error && next) setAddress(next);
      });
      getAddress().then((r) => { if (r.address && !r.error) setAddress(r.address); }).catch(() => {});
    } catch {
      // WatchWalletChanges is optional; connect() still works without it.
    }
    return () => watcher?.stop();
  }, []);

  const disconnectWallet = useCallback(async () => {
    const result = await disconnect();
    if (result.error) throw new Error(messageOf(result.error, 'Varial disconnect failed'));
    setAddress(null);
  }, []);

  const sign = useCallback(async (xdr: string, passphrase: string) => {
    const result = await signTransaction(xdr, { networkPassphrase: passphrase });
    if (result.error || !result.signedTxXdr) {
      throw new Error(messageOf(result.error, 'Varial signing was rejected'));
    }
    return result.signedTxXdr;
  }, []);

  const signMessage = useCallback(async (message: string, addressOverride?: string) => {
    const targetAddr = addressOverride ?? address ?? undefined;
    const result = await varialSignMessage(message, targetAddr ? { address: targetAddr } : undefined);
    if (result.error || !result.signedMessage) {
      throw new Error(messageOf(result.error, 'Varial message signing was rejected'));
    }
    if (typeof result.signedMessage === 'string') return result.signedMessage;
    return Buffer.from(result.signedMessage).toString('base64');
  }, [address]);

  return (
    <WalletContext.Provider value={{ address, connect, switchAccount, disconnectWallet, sign, signMessage }}>
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletState {
  return useContext(WalletContext);
}

export function WalletButton() {
  const { address, connect, switchAccount, disconnectWallet } = useWallet();

  // Disconnected: one direct action. No menu hiding the connection step.
  if (!address) {
    return (
      <Button variant="primary" onClick={() => void connect().catch((e) => alert(errorMessage(e)))}>
        Get started
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button />}>
        {address.slice(0, 8)}…{address.slice(-4)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Your wallet</DropdownMenuLabel>
          <p className="px-2 pb-1 text-[11px] text-muted-foreground">{address}</p>
          <DropdownMenuItem onClick={() => void switchAccount().catch((e) => alert(errorMessage(e)))}>
            Switch account
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void disconnectWallet().catch((e) => alert(errorMessage(e)))}>
          Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
