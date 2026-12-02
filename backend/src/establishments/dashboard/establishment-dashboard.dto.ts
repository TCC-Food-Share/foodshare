import { ApiProperty } from '@nestjs/swagger';

export class EstablishmentDashboardTotalsDto {
  @ApiProperty({ example: 4, description: 'Alimentos visíveis no feed agora' })
  availableFoods!: number;

  @ApiProperty({ example: 3, description: 'Pedidos "Pendente" aguardando resposta' })
  pendingOrders!: number;

  @ApiProperty({ example: 2, description: 'Pedidos "Em andamento" aguardando retirada' })
  inProgressOrders!: number;

  @ApiProperty({ example: 18, description: 'Pedidos "Doado"' })
  donatedOrders!: number;

  @ApiProperty({ example: 6, description: 'Entidades diferentes com ao menos um pedido "Doado"' })
  beneficiariesServed!: number;

  @ApiProperty({
    example: 1,
    description: 'Alimentos "Ativo" vencidos: fora do feed até serem editados ou desativados',
  })
  expiredActiveFoods!: number;
}

export class EstablishmentFoodsByStatusDto {
  @ApiProperty({ example: 4 })
  active!: number;

  @ApiProperty({ example: 1 })
  reserved!: number;

  @ApiProperty({ example: 2 })
  inactive!: number;
}

export class EstablishmentOrdersByStatusDto {
  @ApiProperty({ example: 3 })
  pending!: number;

  @ApiProperty({ example: 2 })
  inProgress!: number;

  @ApiProperty({ example: 4 })
  rejected!: number;

  @ApiProperty({ example: 18 })
  donated!: number;

  @ApiProperty({ example: 1 })
  cancelled!: number;
}

export class EstablishmentDashboardMonthDto {
  @ApiProperty({ example: '2026-11', description: 'Mês no fuso de Brasília (AAAA-MM)' })
  month!: string;

  @ApiProperty({ example: 5, description: 'Alimentos publicados no mês' })
  foods!: number;

  @ApiProperty({ example: 9, description: 'Pedidos recebidos no mês' })
  orders!: number;

  @ApiProperty({ example: 6, description: 'Pedidos recebidos no mês que terminaram "Doado"' })
  donations!: number;
}

export class ExpiringFoodDto {
  @ApiProperty({ example: 12 })
  id!: number;

  @ApiProperty({ example: 'Pão francês' })
  name!: string;

  @ApiProperty({ example: '3.00' })
  quantity!: string;

  @ApiProperty({ example: 'kg' })
  unit!: string;

  @ApiProperty({ example: 'Ativo' })
  status!: string;

  @ApiProperty({ example: '2026-12-04T00:00:00.000Z' })
  expirationDate!: Date;
}

export class WaitingOrderDto {
  @ApiProperty({ example: 31 })
  id!: number;

  @ApiProperty({ example: 'Pão francês' })
  foodName!: string;

  @ApiProperty({ example: 'Casa Novo Amanhã', description: 'Nome público da entidade (RN36)' })
  beneficiaryName!: string;

  @ApiProperty({ example: '2.00' })
  quantity!: string;

  @ApiProperty({ example: 'kg' })
  unit!: string;

  @ApiProperty({ example: '2026-11-28T14:00:00.000Z' })
  orderDate!: Date;

  @ApiProperty({
    example: 4,
    description: 'Dias de calendário desde o pedido, no fuso de Brasília (DT65)',
  })
  daysWaiting!: number;
}

export class EstablishmentDashboardDto {
  @ApiProperty({ type: EstablishmentDashboardTotalsDto })
  totals!: EstablishmentDashboardTotalsDto;

  @ApiProperty({ type: EstablishmentFoodsByStatusDto, description: 'Alimentos não excluídos' })
  foods!: EstablishmentFoodsByStatusDto;

  @ApiProperty({ type: EstablishmentOrdersByStatusDto, description: 'Pedidos não excluídos' })
  orders!: EstablishmentOrdersByStatusDto;

  @ApiProperty({
    type: [EstablishmentDashboardMonthDto],
    description: 'Últimos 6 meses, do mais antigo ao atual',
  })
  monthly!: EstablishmentDashboardMonthDto[];

  @ApiProperty({
    type: [ExpiringFoodDto],
    description: 'Alimentos "Ativo" ou "Reservado" que vencem hoje ou nos próximos 3 dias',
  })
  expiringFoods!: ExpiringFoodDto[];

  @ApiProperty({
    type: [WaitingOrderDto],
    description: 'Pedidos "Pendente" mais antigos primeiro',
  })
  waitingOrders!: WaitingOrderDto[];
}
