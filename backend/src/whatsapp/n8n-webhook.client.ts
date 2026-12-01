import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { ReminderPayload } from './reminder-payload';

export const WEBHOOK_TIMEOUT_MS = 5000;

export const WEBHOOK_SECRET_HEADER = 'X-Webhook-Secret';

export type WebhookFetch = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, 'ok' | 'status'>>;

export type WebhookConfig =
  | { state: 'disabled' }
  | { state: 'misconfigured'; missing: string[] }
  | { state: 'enabled'; url: string; secret: string; frontendUrl: string };

export const N8N_WEBHOOK_FETCH = Symbol('N8N_WEBHOOK_FETCH');

@Injectable()
export class N8nWebhookClient {
  private readonly logger = new Logger(N8nWebhookClient.name);
  private readonly fetch: WebhookFetch;

  constructor(@Optional() @Inject(N8N_WEBHOOK_FETCH) fetchImpl?: WebhookFetch) {
    this.fetch = fetchImpl ?? ((url, init) => globalThis.fetch(url, init));
  }

  config(): WebhookConfig {
    const url = process.env.N8N_WEBHOOK_URL?.trim() ?? '';
    if (!url) return { state: 'disabled' };

    const secret = process.env.N8N_WEBHOOK_SECRET?.trim() ?? '';
    const frontendUrl = (process.env.FRONTEND_URL?.trim() ?? '').replace(/\/+$/, '');
    const missing = [
      ...(secret ? [] : ['N8N_WEBHOOK_SECRET']),
      ...(frontendUrl ? [] : ['FRONTEND_URL']),
    ];
    if (missing.length > 0) return { state: 'misconfigured', missing };

    return { state: 'enabled', url, secret, frontendUrl };
  }

  async send(url: string, secret: string, payload: ReminderPayload): Promise<boolean> {
    const target = `Order ${payload.orderId}: ${payload.kind}`;
    try {
      const response = await this.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [WEBHOOK_SECRET_HEADER]: secret },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
      if (response.ok) return true;
      this.logger.error(`${target} not sent: webhook responded ${response.status}.`);
      return false;
    } catch (error) {
      this.logger.error(`${target} not sent: ${errorMessage(error)}`);
      return false;
    }
  }
}

function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message);
  }
  return String(error);
}
