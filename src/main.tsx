import {StrictMode, lazy, Suspense, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { setDisposableToken } from './disposable/api';
import type { DisposableUser } from './disposable/types';

const DisposableManufacturingApp = lazy(() =>
  import('./disposable/DisposableManufacturingApp.tsx').then((m) => ({
    default: m.DisposableManufacturingApp,
  })),
);

const isDisposableAppRoute =
  window.location.pathname === '/disposable' ||
  window.location.pathname.startsWith('/disposable/') ||
  window.location.hash === '#/disposable' ||
  window.location.hash.startsWith('#/disposable/');

if (!isDisposableAppRoute) {
  // Google Maps Platform Tier 1 Quota / Auth Failure Detection (Existing ERP only)
  (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: 'gm_authFailure' }));
  };
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    origConsoleError.apply(console, args);
    const msg = args.map((a) => String(a)).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: msg }));
    }
  };
}

function RootRouter() {
  const [disposableSession, setDisposableSession] = useState<{
    user: DisposableUser;
    token: string;
  } | null>(null);

  useEffect(() => {
    const onDisposableLogin = (ev: Event) => {
      const customEv = ev as CustomEvent<{ user?: DisposableUser; token?: string }>;
      if (customEv.detail?.user && customEv.detail?.token) {
        setDisposableToken(customEv.detail.token);
        setDisposableSession({ user: customEv.detail.user, token: customEv.detail.token });
      }
    };
    window.addEventListener('mi:disposable-login', onDisposableLogin);
    return () => window.removeEventListener('mi:disposable-login', onDisposableLogin);
  }, []);

  if (isDisposableAppRoute) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F5F3]" />}>
        <DisposableManufacturingApp />
      </Suspense>
    );
  }

  if (disposableSession) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#F4F5F3]" />}>
        <DisposableManufacturingApp
          initialUser={disposableSession.user}
          initialToken={disposableSession.token}
          onExitToMain={() => {
            setDisposableToken(null);
            setDisposableSession(null);
          }}
        />
      </Suspense>
    );
  }

  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootRouter />
  </StrictMode>,
);
