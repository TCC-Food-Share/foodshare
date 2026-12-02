import { BadGatewayException, ConflictException } from '@nestjs/common';

export const EMAIL_DISABLED = 'EMAIL_DISABLED';
export const EMAIL_DELIVERY_FAILED = 'EMAIL_DELIVERY_FAILED';

export const emailDisabled = () =>
  new ConflictException({
    code: EMAIL_DISABLED,
    message: 'Email sending is disabled (RESEND_API_KEY or EMAIL_FROM is not set).',
  });

export const emailDeliveryFailed = () =>
  new BadGatewayException({
    code: EMAIL_DELIVERY_FAILED,
    message: 'Resend did not accept the email.',
  });
