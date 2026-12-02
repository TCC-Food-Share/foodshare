import type { Role } from '@/features/auth/auth-context';
import { ESTABLISHMENT_HOME, FEED_PATH, MY_FOODS_PATH } from '@/features/auth/home-path';
import { INSTITUTION_KINDS, oppositeKindOf } from '@/features/institutions/institution-kind';

export interface NavItem {
  label: string;
  to: string;
}

export function navItemsFor(role: Role | null): NavItem[] {
  const items: NavItem[] = [];

  if (role === 'establishment') {
    items.push({ label: 'Início', to: ESTABLISHMENT_HOME });
    items.push({ label: 'Meus alimentos', to: MY_FOODS_PATH });
    items.push({ label: 'Pedidos recebidos', to: '/pedidos' });
  } else if (role === 'beneficiary') {
    items.push({ label: 'Feed', to: FEED_PATH });
    items.push({ label: 'Meus pedidos', to: '/pedidos' });
  }

  const kind = oppositeKindOf(role);
  if (kind) {
    items.push({ label: INSTITUTION_KINDS[kind].title, to: INSTITUTION_KINDS[kind].basePath });
  }

  items.push({ label: 'Perfil', to: '/perfil' });
  return items;
}
