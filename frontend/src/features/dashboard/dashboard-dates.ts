export const ORDER_EXPIRATION_DAYS = 7;

const DAY_MS = 86_400_000;

const todayInBrasilia = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export function daysUntil(expirationDate: string): number {
  return Math.round(
    (Date.parse(expirationDate.slice(0, 10)) - Date.parse(todayInBrasilia())) / DAY_MS,
  );
}

export function expirationLabel(expirationDate: string): string {
  const days = daysUntil(expirationDate);
  if (days <= 0) return 'Vence hoje';
  if (days === 1) return 'Vence amanhã';
  return `Vence em ${days} dias`;
}

export function waitingLabel(daysWaiting: number): string {
  if (daysWaiting <= 0) return 'Feito hoje';
  if (daysWaiting === 1) return 'Há 1 dia';
  return `Há ${daysWaiting} dias`;
}

export function expiresSoonLabel(daysWaiting: number): string | null {
  const left = ORDER_EXPIRATION_DAYS - daysWaiting;
  if (left > 3) return null;
  if (left <= 0) return 'Expira hoje sem resposta';
  if (left === 1) return 'Expira amanhã sem resposta';
  return `Expira em ${left} dias sem resposta`;
}
