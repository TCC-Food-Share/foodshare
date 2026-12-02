import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  TEST_VERIFICATION_CODE,
  TestVerificationEmailService,
} from './test-verification-email.service';
import type { EmailClient } from './verification-code';

describe('TestVerificationEmailService', () => {
  const send = jest.fn<EmailClient['send']>();
  const logger = { error: jest.fn(), warn: jest.fn() };

  const service = (overrides: ConstructorParameters<typeof TestVerificationEmailService>[0] = {}) =>
    new TestVerificationEmailService({
      fromAddress: 'nao-responda@foodshare.com.br',
      frontendUrl: 'https://app.foodshare.com.br',
      client: { send },
      logger,
      ...overrides,
    });

  beforeEach(() => {
    send.mockReset();
    logger.error.mockReset();
    send.mockResolvedValue({ error: null });
  });

  it('envia o e-mail de confirmação com o código fixo para o endereço informado', async () => {
    await expect(service().send('ana@example.com')).resolves.toEqual({
      email: 'ana@example.com',
      subject: 'Confirme seu e-mail – Food Share',
      code: TEST_VERIFICATION_CODE,
    });

    const message = send.mock.calls[0][0];
    expect(message.from).toBe('Food Share <nao-responda@foodshare.com.br>');
    expect(message.to).toBe('ana@example.com');
    expect(message.html).toContain(TEST_VERIFICATION_CODE);
    expect(message.html).toContain('https://app.foodshare.com.br/email/logo-foodshare.png');
  });

  it('responde EMAIL_DISABLED sem cliente do Resend', async () => {
    await expect(
      service({ apiKey: '', client: undefined }).send('ana@example.com'),
    ).rejects.toMatchObject({ status: 409, response: { code: 'EMAIL_DISABLED' } });
    expect(send).not.toHaveBeenCalled();
  });

  it('responde EMAIL_DISABLED sem remetente', async () => {
    await expect(service({ fromAddress: '' }).send('ana@example.com')).rejects.toMatchObject({
      status: 409,
      response: { code: 'EMAIL_DISABLED' },
    });
  });

  it('responde EMAIL_DELIVERY_FAILED quando o Resend devolve erro', async () => {
    send.mockResolvedValue({ error: { message: 'domain not verified' } });

    await expect(service().send('ana@example.com')).rejects.toMatchObject({
      status: 502,
      response: { code: 'EMAIL_DELIVERY_FAILED' },
    });
    expect(logger.error).toHaveBeenCalledWith(
      'Test email not sent (email-verification): domain not verified',
    );
  });

  it('responde EMAIL_DELIVERY_FAILED quando a chamada ao Resend lança', async () => {
    send.mockRejectedValue(new Error('network down'));

    await expect(service().send('ana@example.com')).rejects.toMatchObject({
      status: 502,
      response: { code: 'EMAIL_DELIVERY_FAILED' },
    });
  });
});
