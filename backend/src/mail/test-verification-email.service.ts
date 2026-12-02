import { Inject, Injectable, Optional } from '@nestjs/common';

import { emailDeliveryFailed, emailDisabled } from './mail.errors';
import {
  mailSetup,
  sendVerificationEmail,
  type VerificationCodeSenderOptions,
} from './verification-code';

export const TEST_VERIFICATION_CODE = '482915';

export const MAIL_OPTIONS = Symbol('MAIL_OPTIONS');

export interface TestVerificationEmailResult {
  email: string;
  subject: string;
  code: string;
}

@Injectable()
export class TestVerificationEmailService {
  constructor(
    @Optional()
    @Inject(MAIL_OPTIONS)
    private readonly options: VerificationCodeSenderOptions = {},
  ) {}

  async send(email: string): Promise<TestVerificationEmailResult> {
    const { client, fromAddress, logger, logoUrl } = mailSetup(this.options);
    if (!client || !fromAddress) throw emailDisabled();

    let failure: string;
    try {
      const { subject, error } = await sendVerificationEmail(client, fromAddress, logoUrl, {
        to: email,
        type: 'email-verification',
        otp: TEST_VERIFICATION_CODE,
      });
      if (!error) return { email, subject, code: TEST_VERIFICATION_CODE };
      failure = error.message;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }

    logger.error(`Test email not sent (email-verification): ${failure}`);
    throw emailDeliveryFailed();
  }
}
