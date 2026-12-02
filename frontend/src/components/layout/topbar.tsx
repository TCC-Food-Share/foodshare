import { MenuIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import logoUrl from '@/assets/logo-foodshare.png';
import { navItemsFor } from '@/components/layout/nav-items';
import { UserMenu } from '@/components/layout/user-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { homePathFor } from '@/features/auth/home-path';
import { useAuth } from '@/features/auth/use-auth';
import { ThemeToggle } from '@/features/theme/theme-toggle';
import { cn } from '@/lib/cn';

export function Topbar() {
  const { role } = useAuth();
  const items = navItemsFor(role);

  return (
    <header className="bg-background sticky top-0 z-40 border-b shadow-xs">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
        <NavLink to={homePathFor(role)} className="flex items-center">
          <img
            src={logoUrl}
            alt="Food Share"
            className="size-10 object-contain dark:rounded-full dark:bg-white dark:p-1"
          />
        </NavLink>

        <nav className="hidden flex-1 items-center gap-1 md:flex">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary-subtle text-primary-subtle-foreground'
                    : 'hover:bg-accent hover:text-accent-foreground text-muted-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex flex-1 items-center justify-end gap-2 md:flex-none">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="hover:bg-accent inline-flex size-9 items-center justify-center rounded-md md:hidden"
              aria-label="Abrir navegação"
            >
              <MenuIcon className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {items.map((item) => (
                <DropdownMenuItem key={item.to} asChild>
                  <NavLink to={item.to}>{item.label}</NavLink>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
