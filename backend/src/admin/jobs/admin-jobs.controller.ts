import { Body, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { Session } from '@thallesp/nestjs-better-auth';

import { AuditService } from '../../audit/audit.service';
import { AdminController } from '../../auth/admin-controller.decorator';
import { JobsService } from '../../jobs/jobs.service';
import { OrderRemindersService } from '../../jobs/order-reminders.service';
import { TestVerificationEmailService } from '../../mail/test-verification-email.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RunJobResponseDto } from './dto/run-job-response.dto';
import { TestEmailDto, TestEmailResponseDto } from './dto/test-email.dto';
import { TestReminderDto, TestReminderResponseDto } from './dto/test-reminder.dto';

@AdminController('jobs')
export class AdminJobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly auditService: AuditService,
    private readonly prisma: PrismaService,
    private readonly orderReminders: OrderRemindersService,
    private readonly testEmail: TestVerificationEmailService,
  ) {}

  @Post('emails/test')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Disparo manual do e-mail de confirmação',
    description:
      'Envia pelo Resend o e-mail de confirmação de cadastro (RF75), com o mesmo modelo e ' +
      'remetente do envio real, para o endereço informado. O código é fictício e fixo ' +
      '(`482915`) e não confirma nenhuma conta; o destinatário não precisa estar cadastrado. ' +
      'Serve para conferir visual e entrega. Cada disparo gasta um e-mail da cota do Resend. ' +
      'O disparo é registrado na auditoria (`job.test_email`). Restrita a administradores.',
  })
  @ApiOkResponse({ description: 'O Resend aceitou o e-mail.', type: TestEmailResponseDto })
  @ApiBadRequestResponse({ description: 'E-mail inválido.' })
  @ApiConflictResponse({
    description:
      'Envio de e-mail desligado: `RESEND_API_KEY` ou `EMAIL_FROM` vazio ' +
      '(`code: EMAIL_DISABLED`).',
  })
  @ApiBadGatewayResponse({
    description: 'O Resend recusou o e-mail ou estava inacessível (`code: EMAIL_DELIVERY_FAILED`).',
  })
  @ApiUnauthorizedResponse({ description: 'Requisição sem sessão autenticada válida.' })
  async testEmailSend(
    @Session() session: UserSession,
    @Body() dto: TestEmailDto,
  ): Promise<TestEmailResponseDto> {
    const result = await this.testEmail.send(dto.email);

    await this.prisma.$transaction((tx) =>
      this.auditService.record(tx, {
        administrator: {
          id: Number(session.user.id),
          name: session.user.name,
          email: session.user.email,
        },
        action: 'job.test_email',
        entityType: 'Job',
        entityId: 'email-verification',
        details: { type: 'email-verification' },
      }),
    );

    return result;
  }

  @Post('reminders/test')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Disparo manual de lembrete por WhatsApp',
    description:
      'Dispara um lembrete pela mesma lógica dos lembretes automáticos (RF73, RF74): mesma ' +
      'configuração do webhook do n8n, mesma conversão do celular (DT68) e mesmo corpo. A ' +
      'diferença é que a mensagem vai para o celular informado, com dados fixos de exemplo ' +
      '(Padaria Pão Bom, Lar Esperança, 2,5 kg de Arroz), sem pedido real e sem gravar nada ' +
      'em `order_reminder`; o link aponta para a lista de pedidos. Serve para conferir o ' +
      'texto e a entrega da mensagem. O disparo é registrado na auditoria ' +
      '(`job.test_reminder`). Restrita a administradores.',
  })
  @ApiOkResponse({
    description: 'O n8n aceitou o lembrete. Devolve o corpo enviado ao webhook.',
    type: TestReminderResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Tipo de lembrete inválido, ou celular sem 11 dígitos (`code: INVALID_WHATSAPP_PHONE`).',
  })
  @ApiConflictResponse({
    description:
      'Lembretes desligados (`code: WHATSAPP_REMINDERS_DISABLED`, `N8N_WEBHOOK_URL` vazio) ou ' +
      'configuração incompleta (`code: WHATSAPP_REMINDERS_MISCONFIGURED`).',
  })
  @ApiBadGatewayResponse({
    description:
      'O webhook do n8n respondeu fora de 2xx, demorou mais de 5 segundos ou estava ' +
      'inacessível (`code: WHATSAPP_WEBHOOK_FAILED`).',
  })
  @ApiUnauthorizedResponse({ description: 'Requisição sem sessão autenticada válida.' })
  async testReminder(
    @Session() session: UserSession,
    @Body() dto: TestReminderDto,
  ): Promise<TestReminderResponseDto> {
    const payload = await this.orderReminders.sendTestReminder(dto.kind, dto.phone);

    await this.prisma.$transaction((tx) =>
      this.auditService.record(tx, {
        administrator: {
          id: Number(session.user.id),
          name: session.user.name,
          email: session.user.email,
        },
        action: 'job.test_reminder',
        entityType: 'Job',
        entityId: dto.kind,
        details: { kind: dto.kind },
      }),
    );

    return payload;
  }

  @Post(':name/run')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Execução manual de tarefa',
    description:
      'Executa imediatamente uma tarefa agendada do sistema, para testes sem esperar o ' +
      'horário programado. Tarefas disponíveis: `unverified-accounts-cleanup` (limpeza das ' +
      'contas não confirmadas, RN48), `order-expiration` (expiração de pedidos pendentes, ' +
      'RF72), `establishment-reminders` (lembrete por WhatsApp ao estabelecimento no 5º dia ' +
      'de pedido pendente, RF74) e `entity-reminders` (lembretes por WhatsApp à entidade no ' +
      '3º e no 7º dia de pedido em andamento, RF73). Nas tarefas de lembrete, `affected` é o ' +
      'número de lembretes enviados. A execução é registrada na auditoria (`job.run`). ' +
      'Restrita a administradores.',
  })
  @ApiOkResponse({ description: 'Tarefa executada.', type: RunJobResponseDto })
  @ApiNotFoundResponse({ description: 'Nenhuma tarefa com esse nome (`code: JOB_NOT_FOUND`).' })
  @ApiUnauthorizedResponse({ description: 'Requisição sem sessão autenticada válida.' })
  async run(
    @Session() session: UserSession,
    @Param('name') name: string,
  ): Promise<RunJobResponseDto> {
    const { affected } = await this.jobsService.run(name);

    await this.prisma.$transaction((tx) =>
      this.auditService.record(tx, {
        administrator: {
          id: Number(session.user.id),
          name: session.user.name,
          email: session.user.email,
        },
        action: 'job.run',
        entityType: 'Job',
        entityId: name,
        details: { affected },
      }),
    );

    return { name, affected };
  }
}
