import { BadGatewayException, BadRequestException, ConflictException } from '@nestjs/common';

export const INVALID_WHATSAPP_PHONE = 'INVALID_WHATSAPP_PHONE';
export const WHATSAPP_REMINDERS_DISABLED = 'WHATSAPP_REMINDERS_DISABLED';
export const WHATSAPP_REMINDERS_MISCONFIGURED = 'WHATSAPP_REMINDERS_MISCONFIGURED';
export const WHATSAPP_WEBHOOK_FAILED = 'WHATSAPP_WEBHOOK_FAILED';

export const invalidWhatsappPhone = () =>
  new BadRequestException({
    code: INVALID_WHATSAPP_PHONE,
    message: 'Phone must be a mobile number with 11 digits (area code + number).',
  });

export const whatsappRemindersDisabled = () =>
  new ConflictException({
    code: WHATSAPP_REMINDERS_DISABLED,
    message: 'WhatsApp reminders are disabled (N8N_WEBHOOK_URL is empty).',
  });

export const whatsappRemindersMisconfigured = (missing: string[]) =>
  new ConflictException({
    code: WHATSAPP_REMINDERS_MISCONFIGURED,
    message: `WhatsApp reminders are misconfigured (${missing.join(', ')} not set).`,
  });

export const whatsappWebhookFailed = () =>
  new BadGatewayException({
    code: WHATSAPP_WEBHOOK_FAILED,
    message: 'The n8n webhook did not accept the reminder.',
  });
