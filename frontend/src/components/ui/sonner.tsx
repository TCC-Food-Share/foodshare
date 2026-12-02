import { Toaster as Sonner, type ToasterProps } from 'sonner';

import { useTheme } from '@/features/theme/use-theme';

function Toaster({ ...props }: ToasterProps) {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      style={
        {
          '--normal-bg': 'var(--primary)',
          '--normal-text': 'var(--primary-foreground)',
          '--normal-border': 'var(--primary)',
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
