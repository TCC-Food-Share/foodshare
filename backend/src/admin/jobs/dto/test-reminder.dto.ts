import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString } from 'class-validator';

import { OrderReminderKind } from '../../../../generated/prisma/client';

export class TestReminderDto {
  @ApiProperty({
    enum: OrderReminderKind,
    example: OrderReminderKind.ENTITY_DAY_3,
    description:
      'Tipo do lembrete: `ESTABLISHMENT_DAY_5` (estabelecimento, 5º dia de pedido pendente), ' +
      '`ENTITY_DAY_3` (entidade, 3º dia de pedido em andamento) ou `ENTITY_DAY_7` ' +
      '(entidade, 7º dia de pedido em andamento).',
  })
  @IsEnum(OrderReminderKind)
  kind!: OrderReminderKind;

  @ApiProperty({
    example: '(18) 99999-9999',
    description:
      'Celular que recebe o lembrete: DDD + número com nono dígito (11 dígitos), com ou sem ' +
      'máscara. Vale a mesma regra do celular institucional nos lembretes automáticos (DT68).',
  })
  @IsString()
  phone!: string;
}

export class TestReminderResponseDto {
  @ApiProperty({ enum: OrderReminderKind, example: OrderReminderKind.ENTITY_DAY_3 })
  kind!: OrderReminderKind;

  @ApiProperty({ example: '5518999999999', description: 'Número no formato enviado ao n8n.' })
  phone!: string;

  @ApiProperty({ example: 'Lar Esperança', description: 'Nome de quem recebe a mensagem.' })
  institutionName!: string;

  @ApiProperty({ example: 'Padaria Pão Bom', description: 'Nome da outra instituição.' })
  counterpartName!: string;

  @ApiProperty({ example: 'Arroz' })
  foodName!: string;

  @ApiProperty({ example: '2,5' })
  quantity!: string;

  @ApiProperty({ example: 'kg' })
  unit!: string;

  @ApiProperty({ example: 0, description: 'Sempre 0: o lembrete de teste não tem pedido.' })
  orderId!: number;

  @ApiProperty({ example: 'http://localhost:5173/pedidos' })
  orderUrl!: string;
}
