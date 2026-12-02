import { describe, expect, it } from '@jest/globals';

import { toWhatsappNumber } from './whatsapp-phone';

describe('toWhatsappNumber', () => {
  it('converte o celular com máscara para o formato internacional', () => {
    expect(toWhatsappNumber('(18) 99999-9999')).toBe('5518999999999');
  });

  it('aceita o celular só com dígitos', () => {
    expect(toWhatsappNumber('18999999999')).toBe('5518999999999');
  });

  it('recusa telefone fixo de 10 dígitos', () => {
    expect(toWhatsappNumber('(18) 3622-1234')).toBeNull();
  });

  it('recusa valor vazio', () => {
    expect(toWhatsappNumber('')).toBeNull();
  });
});
