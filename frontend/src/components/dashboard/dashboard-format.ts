export const SERIES_BLUE = { light: '#1d4ed8', dark: '#3b6fe6' };
export const SERIES_ORANGE = { light: '#eb6834', dark: '#d95926' };

export const numberFormat = new Intl.NumberFormat('pt-BR');

const MONTH_FORMAT = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const label = MONTH_FORMAT.format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  return label.replace('.', '').replace(/^./, (first) => first.toUpperCase());
}
