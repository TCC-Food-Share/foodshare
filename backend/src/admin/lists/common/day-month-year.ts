export const dayMonthYear = (timeZone: string) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' });

export const brasiliaDay = dayMonthYear('America/Sao_Paulo');
