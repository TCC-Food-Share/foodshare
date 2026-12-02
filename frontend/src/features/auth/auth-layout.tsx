import type { ReactNode } from 'react';

import { BrandPanel } from '@/features/auth/brand-panel';
import { ThemeToggle } from '@/features/theme/theme-toggle';
import { cn } from '@/lib/cn';

export function AuthLayout({
  children,
  contentClassName,
}: {
  children: ReactNode;
  contentClassName?: string;
}) {
  return (
    <div className="flex min-h-svh">
      <BrandPanel />

      <div className="relative flex flex-1 items-center justify-center p-6">
        <ThemeToggle className="absolute top-4 right-4" />
        <div className={cn('w-full max-w-sm', contentClassName)}>{children}</div>
      </div>
    </div>
  );
}
