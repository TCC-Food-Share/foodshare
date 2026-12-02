import { Module } from '@nestjs/common';

import { TestVerificationEmailService } from './test-verification-email.service';

@Module({
  providers: [TestVerificationEmailService],
  exports: [TestVerificationEmailService],
})
export class MailModule {}
