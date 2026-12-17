import React, { useEffect, useState } from 'react';
import { disposableFetch, setDisposableToken } from './api';
import { AccountantPortal } from './AccountantPortal';
import { DisposableLoginScreen } from './DisposableLoginScreen';
import { OperatorTodayWorkPortal } from './OperatorTodayWorkPortal';
import type { DisposableUser } from './types';

export const DisposableManufacturingApp: React.FC<{
  initialUser?: DisposableUser | null;
  initialToken?: string | null;
  onExitToMain?: () => void;
}> = ({ initialUser = null, initialToken = null, onExitToMain }) => {
  if (initialToken) {
    setDisposableToken(initialToken);
  }
  const [user, setUser] = useState<DisposableUser | null>(initialUser);

  useEffect(() => {
    if (initialToken) {
      setDisposableToken(initialToken);
    }
    if (initialUser) {
      setUser(initialUser);
    }
  }, [initialUser, initialToken]);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Monika Paper Cup Manufacturing — Production & Carton Tracking';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await disposableFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout cleanup
    } finally {
      setDisposableToken(null);
      setUser(null);
      if (onExitToMain) {
        onExitToMain();
      }
    }
  };

  if (!user) {
    return <DisposableLoginScreen onAuthenticated={(u) => setUser(u)} />;
  }

  if (user.role === 'MACHINE_OPERATOR') {
    return <OperatorTodayWorkPortal user={user} onLogout={handleLogout} />;
  }

  return <AccountantPortal user={user} onLogout={handleLogout} />;
};
