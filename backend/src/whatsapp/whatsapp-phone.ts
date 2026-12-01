const BRAZIL_COUNTRY_CODE = '55';
const MOBILE_DIGITS = 11;

// Same rule as whatsappUrl in frontend/src/lib/whatsapp.ts; keep both in sync.
export function toWhatsappNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== MOBILE_DIGITS) return null;
  return `${BRAZIL_COUNTRY_CODE}${digits}`;
}
