const BRAZIL_COUNTRY_CODE = '55';
const MOBILE_DIGITS = 11;

export const WHATSAPP_REMINDER_NOTICE = 'Este número receberá lembretes de pedidos por WhatsApp.';

/**
 * Link `wa.me` com o número em formato internacional (RF09), ou `null` quando o número não
 * é de celular. O cadastro aceita também telefone fixo (10 dígitos), que não tem WhatsApp.
 * Mesma regra de toWhatsappNumber em backend/src/whatsapp/whatsapp-phone.ts; manter as duas iguais.
 */
export function whatsappUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== MOBILE_DIGITS) return null;
  return `https://wa.me/${BRAZIL_COUNTRY_CODE}${digits}`;
}
