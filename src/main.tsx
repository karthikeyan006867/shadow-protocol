import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { LoadingScreen } from './components/auth/LoadingScreen.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import App from './App.tsx';
import './index.css';

function getBuildTimeClerkKey(): string {
  const candidates = [
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
    import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    typeof __CLERK_PUBLISHABLE_KEY__ !== 'undefined' ? __CLERK_PUBLISHABLE_KEY__ : '',
  ];
  for (const val of candidates) {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    if (trimmed.startsWith('pk_')) return trimmed;
  }
  return '';
}

const buildTimeClerkKey = getBuildTimeClerkKey();

const RootBootstrap: React.FC = () => {
  const [clerkPubKey, setClerkPubKey] = useState<string>(buildTimeClerkKey);
  const [resolved, setResolved] = useState<boolean>(Boolean(buildTimeClerkKey));

  useEffect(() => {
    if (buildTimeClerkKey) return;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);

    fetch('/api/health', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { clerkPublishableKey?: string | null } | null) => {
        if (!active) return;
        const runtimeKey =
          typeof data?.clerkPublishableKey === 'string' ? data.clerkPublishableKey.trim() : '';
        if (runtimeKey.startsWith('pk_')) {
          setClerkPubKey(runtimeKey);
        }
      })
      .catch(() => {
        // Offline or local-only mode: keep guest/offline play available
      })
      .finally(() => {
        window.clearTimeout(timer);
        if (active) setResolved(true);
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  if (!resolved) {
    return <LoadingScreen />;
  }

  if (clerkPubKey.startsWith('pk_')) {
    return (
      <ClerkProvider
        publishableKey={clerkPubKey}
        afterSignOutUrl="/"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
      >
        <App clerkEnabled={true} />
      </ClerkProvider>
    );
  }

  return <App clerkEnabled={false} />;
};

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <RootBootstrap />
  </ErrorBoundary>
);
