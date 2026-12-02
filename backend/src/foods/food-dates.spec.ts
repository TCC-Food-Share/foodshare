import { describe, expect, it } from '@jest/globals';

import {
  brasiliaMidnight,
  dateInBrasilia,
  daysBefore,
  startOfTodayInBrasiliaUtc,
} from './food-dates';

describe('food-dates', () => {
  it('usa o dia de Brasília mesmo quando em UTC já é o dia seguinte', () => {
    const lateEvening = new Date('2026-11-02T01:30:00.000Z');

    expect(dateInBrasilia(lateEvening)).toBe('2026-11-01');
    expect(startOfTodayInBrasiliaUtc(lateEvening)).toEqual(new Date('2026-11-01T00:00:00.000Z'));
  });

  it('devolve o dia de hoje à meia-noite UTC durante o dia', () => {
    expect(startOfTodayInBrasiliaUtc(new Date('2026-11-08T11:00:00.000Z'))).toEqual(
      new Date('2026-11-08T00:00:00.000Z'),
    );
  });

  it('subtrai dias atravessando mês e ano', () => {
    expect(daysBefore('2026-11-08', 6)).toBe('2026-11-02');
    expect(daysBefore('2026-03-03', 6)).toBe('2026-02-25');
    expect(daysBefore('2027-01-03', 7)).toBe('2026-12-27');
  });

  it('combina com a meia-noite de Brasília', () => {
    expect(brasiliaMidnight(daysBefore('2026-11-08', 6))).toEqual(
      new Date('2026-11-02T03:00:00.000Z'),
    );
  });
});
