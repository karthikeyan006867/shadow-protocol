import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import App from './App.tsx';
import './index.css';

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '';
const hasValidClerk = clerkPubKey.startsWith('pk_');

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {hasValidClerk ? (
      <ClerkProvider publishableKey={clerkPubKey} afterSignOutUrl="/">
        <App clerkEnabled={true} />
      </ClerkProvider>
    ) : (
      <App clerkEnabled={false} />
    )}
  </ErrorBoundary>
);
