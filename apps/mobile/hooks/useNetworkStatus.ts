import { useEffect, useState, useCallback } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  checking: boolean;
  refresh: () => Promise<void>;
}

export function useNetworkStatus(): NetworkStatus {
  const [isConnected, setIsConnected] = useState(true);
  const [isInternetReachable, setIsInternetReachable] = useState<boolean | null>(true);
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const state = await Network.getNetworkStateAsync();
      setIsConnected(state.isConnected ?? true);
      setIsInternetReachable(state.isInternetReachable ?? state.isConnected ?? true);
    } catch {
      // If platform does not implement Network.getNetworkStateAsync, rely on request errors.
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    let subscription: { remove: () => void } | null = null;
    try {
      subscription = Network.addNetworkStateListener((state) => {
        setIsConnected(state.isConnected ?? true);
        setIsInternetReachable(state.isInternetReachable ?? state.isConnected ?? true);
      });
    } catch {
      // Listener optional on web fallback
    }

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refresh();
      }
    });

    return () => {
      subscription?.remove();
      appSub.remove();
    };
  }, [refresh]);

  return {
    isConnected: isConnected && isInternetReachable !== false,
    isInternetReachable,
    checking,
    refresh,
  };
}
