import type { Role } from '@/features/auth/auth-context';

export const ADMIN_HOME = '/admin';
export const FEED_PATH = '/feed';
export const ESTABLISHMENT_HOME = '/inicio';
export const MY_FOODS_PATH = '/meus-alimentos';

export const INSTITUTION_ROLES: Role[] = ['establishment', 'beneficiary'];

export function homePathFor(role: Role | null): string {
  if (role === 'administrator') return ADMIN_HOME;
  if (role === 'establishment') return ESTABLISHMENT_HOME;
  return FEED_PATH;
}

function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_HOME || pathname.startsWith(`${ADMIN_HOME}/`);
}

export function isPathOfRoleArea(role: Role | null, pathname: string): boolean {
  return role === 'administrator' ? isAdminPath(pathname) : !isAdminPath(pathname);
}
