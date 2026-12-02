import { Module } from '@nestjs/common';

import { N8nWebhookClient } from './n8n-webhook.client';

@Module({
  providers: [N8nWebhookClient],
  exports: [N8nWebhookClient],
})
export class WhatsappModule {}
