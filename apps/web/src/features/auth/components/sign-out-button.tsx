'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { authRequest } from '@/features/auth/client';

export function SignOutButton({ redirectTo = '/' }: { redirectTo?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        // Revoking server-side is what matters; a network failure must not
        // strand the user on a page they think they have left.
        await authRequest('/auth/logout').catch(() => undefined);
        router.refresh();
        router.replace(redirectTo);
      }}
    >
      {pending ? 'Signing out...' : 'Sign Out'}
    </Button>
  );
}
