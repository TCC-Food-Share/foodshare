import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';

import { OrderReminderKind } from '../../generated/prisma/client';
import { N8nWebhookClient, WEBHOOK_TIMEOUT_MS, WebhookFetch } from './n8n-webhook.client';
import { ReminderPayload } from './reminder-payload';

const ENV_KEYS = ['N8N_WEBHOOK_URL', 'N8N_WEBHOOK_SECRET', 'FRONTEND_URL'] as const;

const PAYLOAD: ReminderPayload = {
  kind: OrderReminderKind.ENTITY_DAY_3,
  phone: '5518999999999',
  institutionName: 'Lar Esperança',
  counterpartName: 'Padaria Pão Bom',
  foodName: 'Arroz',
  quantity: '2,5',
  unit: 'kg',
  orderId: 123,
  orderUrl: 'http://localhost:5173/pedidos/123',
};

describe('N8nWebhookClient', () => {
  const saved: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    jest.restoreAllMocks();
  });

  describe('config', () => {
    it('fica desligado com N8N_WEBHOOK_URL vazio', () => {
      process.env.N8N_WEBHOOK_URL = '  ';
      process.env.N8N_WEBHOOK_SECRET = 'secret';

      expect(new N8nWebhookClient().config()).toEqual({ state: 'disabled' });
    });

    it('acusa configuração incompleta sem segredo', () => {
      process.env.N8N_WEBHOOK_URL = 'http://n8n.local/webhook/x';
      process.env.FRONTEND_URL = 'http://localhost:5173';

      expect(new N8nWebhookClient().config()).toEqual({
        state: 'misconfigured',
        missing: ['N8N_WEBHOOK_SECRET'],
      });
    });

    it('acusa configuração incompleta sem FRONTEND_URL', () => {
      process.env.N8N_WEBHOOK_URL = 'http://n8n.local/webhook/x';
      process.env.N8N_WEBHOOK_SECRET = 'secret';

      expect(new N8nWebhookClient().config()).toEqual({
        state: 'misconfigured',
        missing: ['FRONTEND_URL'],
      });
    });

    it('liga com as três variáveis e tira a barra final do FRONTEND_URL', () => {
      process.env.N8N_WEBHOOK_URL = ' http://n8n.local/webhook/x ';
      process.env.N8N_WEBHOOK_SECRET = 'secret';
      process.env.FRONTEND_URL = 'https://app.foodshare.com.br/';

      expect(new N8nWebhookClient().config()).toEqual({
        state: 'enabled',
        url: 'http://n8n.local/webhook/x',
        secret: 'secret',
        frontendUrl: 'https://app.foodshare.com.br',
      });
    });
  });

  describe('send', () => {
    function clientWith(impl: WebhookFetch) {
      const fetch = jest.fn<WebhookFetch>(impl);
      const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      return { client: new N8nWebhookClient(fetch), fetch, logError };
    }

    it('envia POST com o JSON e o header de segredo', async () => {
      const { client, fetch } = clientWith(() => Promise.resolve({ ok: true, status: 200 }));

      await expect(client.send('http://n8n.local/hook', 'secret', PAYLOAD)).resolves.toBe(true);

      const [url, init] = fetch.mock.calls[0];
      expect(url).toBe('http://n8n.local/hook');
      expect(init.method).toBe('POST');
      expect(init.headers).toEqual({
        'Content-Type': 'application/json',
        'X-Webhook-Secret': 'secret',
      });
      expect(JSON.parse(init.body as string)).toEqual(PAYLOAD);
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('devolve false em resposta fora de 2xx e loga sem o telefone', async () => {
      const { client, logError } = clientWith(() => Promise.resolve({ ok: false, status: 500 }));

      await expect(client.send('http://n8n.local/hook', 'secret', PAYLOAD)).resolves.toBe(false);

      expect(logError).toHaveBeenCalledWith(
        'Order 123: ENTITY_DAY_3 not sent: webhook responded 500.',
      );
      expect(JSON.stringify(logError.mock.calls)).not.toContain(PAYLOAD.phone);
      expect(JSON.stringify(logError.mock.calls)).not.toContain('secret');
    });

    it('devolve false em erro de rede sem lançar', async () => {
      const { client, logError } = clientWith(() => Promise.reject(new Error('ECONNREFUSED')));

      await expect(client.send('http://n8n.local/hook', 'secret', PAYLOAD)).resolves.toBe(false);

      expect(logError).toHaveBeenCalledWith('Order 123: ENTITY_DAY_3 not sent: ECONNREFUSED');
    });

    it('usa timeout de 5 segundos e devolve false quando ele estoura', async () => {
      const timeout = jest.spyOn(AbortSignal, 'timeout');
      const { client, logError } = clientWith(() =>
        Promise.reject(
          new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
        ),
      );

      await expect(client.send('http://n8n.local/hook', 'secret', PAYLOAD)).resolves.toBe(false);

      expect(timeout).toHaveBeenCalledWith(WEBHOOK_TIMEOUT_MS);
      expect(WEBHOOK_TIMEOUT_MS).toBe(5000);
      expect(logError).toHaveBeenCalledWith(
        'Order 123: ENTITY_DAY_3 not sent: The operation was aborted due to timeout',
      );
    });
  });
});
