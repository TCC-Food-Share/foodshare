import { Logger } from '@nestjs/common';
import { Resend } from 'resend';

import { EMAIL_LOGO_PNG_BASE64 } from './email-logo';

export type VerificationCodeType = 'forget-password' | 'email-verification';

interface UserLookup {
  user: {
    findUnique(args: {
      where: { email: string };
      select: { deleted: true };
    }): Promise<{ deleted: boolean } | null>;
  };
}

interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments: EmailAttachment[];
}

interface EmailAttachment {
  content: string;
  filename: string;
  contentType: string;
  contentId: string;
}

export interface EmailClient {
  send(message: EmailMessage): Promise<{ error: { message: string } | null }>;
}

export interface VerificationCodeSenderOptions {
  apiKey?: string;
  fromAddress?: string;
  isProduction?: boolean;
  client?: EmailClient;
  logger?: Pick<Logger, 'error' | 'warn'>;
}

interface Template {
  subject: string;
  heading: string;
  intro: string;
  ignoreNote: string;
}

const TEMPLATES: Record<VerificationCodeType, Template> = {
  'forget-password': {
    subject: 'Seu código de recuperação de senha – Food Share',
    heading: 'Redefina sua senha',
    intro: 'Use o código abaixo para redefinir sua senha no Food Share.',
    ignoreNote: 'Se não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.',
  },
  'email-verification': {
    subject: 'Confirme seu e-mail – Food Share',
    heading: 'Confirme seu e-mail',
    intro: 'Use o código abaixo para confirmar seu e-mail no Food Share.',
    ignoreNote: 'Se você não se cadastrou no Food Share, ignore este e-mail.',
  },
};

const SENDER_NAME = 'Food Share';

const VALIDITY = 'O código vale por 10 minutos.';

const TAGLINE = 'Conectando quem doa com quem precisa';

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const COLOR = {
  primary: '#1d4ed8',
  primaryDark: '#1e3a8a',
  primarySubtle: '#eff6ff',
  page: '#f5f5f5',
  card: '#ffffff',
  text: '#0a0a0a',
  muted: '#737373',
  border: '#e5e5e5',
};

function isVerificationCodeType(type: string): type is VerificationCodeType {
  return type === 'forget-password' || type === 'email-verification';
}

const LOGO_CONTENT_ID = 'logo-foodshare';

const LOGO_ATTACHMENT: EmailAttachment = {
  content: EMAIL_LOGO_PNG_BASE64,
  filename: 'logo-foodshare.png',
  contentType: 'image/png',
  contentId: LOGO_CONTENT_ID,
};

function brandHeader(): string {
  const logo = `<td style="padding-right: 12px; vertical-align: middle"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="44" height="44" align="center" valign="middle" style="width: 44px; height: 44px; background-color: #ffffff; border-radius: 22px"><img src="cid:${LOGO_CONTENT_ID}" width="34" height="34" alt="" style="display: block; width: 34px; height: 34px; border: 0"></td></tr></table></td>`;
  return [
    `<tr><td bgcolor="${COLOR.primary}" style="background-color: ${COLOR.primary}; background-image: linear-gradient(180deg, ${COLOR.primary}, ${COLOR.primaryDark}); padding: 28px 32px; border-radius: 12px 12px 0 0">`,
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>',
    logo,
    `<td style="vertical-align: middle; font-family: ${FONT}; font-size: 22px; font-weight: 600; letter-spacing: -0.3px; color: #ffffff">Food Share</td>`,
    '</tr></table>',
    `<p style="margin: 16px 0 0; font-family: ${FONT}; font-size: 14px; color: #dbeafe">${TAGLINE}</p>`,
    '</td></tr>',
  ].join('');
}

export function buildVerificationEmail(
  type: VerificationCodeType,
  otp: string,
): Pick<EmailMessage, 'subject' | 'text' | 'html' | 'attachments'> {
  const { subject, heading, intro, ignoreNote } = TEMPLATES[type];

  const text = [
    `💙 Food Share`,
    heading,
    intro,
    otp,
    VALIDITY,
    ignoreNote,
    `Equipe Food Share · ${TAGLINE}`,
  ].join('\n\n');

  const html = [
    '<!doctype html>',
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
    `<title>${subject}</title></head>`,
    `<body style="margin: 0; padding: 0; background-color: ${COLOR.page}">`,
    `<div style="display: none; max-height: 0; overflow: hidden; opacity: 0">Seu código é ${otp}. ${VALIDITY}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.page}" style="background-color: ${COLOR.page}">`,
    '<tr><td align="center" style="padding: 32px 16px">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px">',
    brandHeader(),
    `<tr><td bgcolor="${COLOR.card}" style="background-color: ${COLOR.card}; padding: 36px 32px 32px; border: 1px solid ${COLOR.border}; border-top: 0; border-radius: 0 0 12px 12px; font-family: ${FONT}; color: ${COLOR.text}">`,
    `<h1 style="margin: 0 0 12px; font-size: 24px; line-height: 1.3; font-weight: 700; letter-spacing: -0.3px; color: ${COLOR.text}">${heading}</h1>`,
    `<p style="margin: 0 0 28px; font-size: 16px; line-height: 1.6; color: ${COLOR.text}">${intro}</p>`,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">',
    `<tr><td align="center" bgcolor="${COLOR.primarySubtle}" style="background-color: ${COLOR.primarySubtle}; border: 1px solid #bfdbfe; border-radius: 10px; padding: 22px 16px">`,
    `<p style="margin: 0 0 6px; font-size: 12px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: ${COLOR.primary}">Seu código</p>`,
    `<p style="margin: 0; font-family: 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace; font-size: 34px; line-height: 1.2; font-weight: 700; letter-spacing: 10px; padding-left: 10px; color: ${COLOR.primary}">${otp}</p>`,
    '</td></tr></table>',
    `<p style="margin: 20px 0 0; font-size: 14px; line-height: 1.6; color: ${COLOR.text}">⏱️ ${VALIDITY}</p>`,
    `<p style="margin: 24px 0 0; padding-top: 20px; border-top: 1px solid ${COLOR.border}; font-size: 13px; line-height: 1.6; color: ${COLOR.muted}">${ignoreNote}</p>`,
    `<p style="margin: 20px 0 0; font-size: 14px; line-height: 1.6; color: ${COLOR.text}">💙 Equipe Food Share</p>`,
    '</td></tr>',
    `<tr><td align="center" style="padding: 20px 16px 0; font-family: ${FONT}; font-size: 12px; line-height: 1.6; color: ${COLOR.muted}">`,
    'Mensagem automática, enviada porque este e-mail foi usado no Food Share. Não é preciso responder.',
    '</td></tr>',
    '</table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('');

  return { subject, text, html, attachments: [LOGO_ATTACHMENT] };
}

function resendClient(apiKey: string): EmailClient {
  const resend = new Resend(apiKey);
  return { send: (message) => resend.emails.send(message) };
}

export interface MailSetup {
  client?: EmailClient;
  fromAddress?: string;
  isProduction: boolean;
  logger: Pick<Logger, 'error' | 'warn'>;
}

export function mailSetup(options: VerificationCodeSenderOptions = {}): MailSetup {
  const apiKey = options.apiKey ?? process.env.RESEND_API_KEY?.trim();
  return {
    client: options.client ?? (apiKey ? resendClient(apiKey) : undefined),
    fromAddress: options.fromAddress ?? process.env.EMAIL_FROM?.trim(),
    isProduction: options.isProduction ?? process.env.NODE_ENV === 'production',
    logger: options.logger ?? new Logger('VerificationCode'),
  };
}

export async function sendVerificationEmail(
  client: EmailClient,
  fromAddress: string,
  message: { to: string; type: VerificationCodeType; otp: string },
): Promise<{ subject: string; error: { message: string } | null }> {
  const email = buildVerificationEmail(message.type, message.otp);
  const { error } = await client.send({
    from: `${SENDER_NAME} <${fromAddress}>`,
    to: message.to,
    ...email,
  });
  return { subject: email.subject, error };
}

/**
 * `sendVerificationOTP` do plugin `emailOTP`. Responde na hora e entrega o
 * e-mail em segundo plano, para que a resposta tenha o mesmo tempo para conta
 * ativa, inexistente ou excluída (DT36).
 */
export function createVerificationCodeSender(
  prisma: UserLookup,
  options: VerificationCodeSenderOptions = {},
) {
  const { client, fromAddress, isProduction, logger } = mailSetup(options);

  async function deliver(email: string, otp: string, type: VerificationCodeType): Promise<void> {
    const user = await prisma.user.findUnique({ where: { email }, select: { deleted: true } });
    if (!user || user.deleted) return;

    if (!client || !fromAddress) {
      if (isProduction) {
        logger.error(`Email not sent (${type}): RESEND_API_KEY or EMAIL_FROM is not set.`);
      } else {
        logger.warn(`Email not sent (${type}), no RESEND_API_KEY. Code for ${email}: ${otp}`);
      }
      return;
    }

    const { error } = await sendVerificationEmail(client, fromAddress, {
      to: email,
      type,
      otp,
    });
    if (error) {
      logger.error(`Email not sent (${type}): ${error.message}`);
    }
  }

  return function sendVerificationCode(data: {
    email: string;
    otp: string;
    type: string;
  }): Promise<void> {
    const { email, otp, type } = data;
    if (!isVerificationCodeType(type)) return Promise.resolve();

    void deliver(email, otp, type).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Email not sent (${type}): ${message}`);
    });
    return Promise.resolve();
  };
}
