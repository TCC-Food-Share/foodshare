import { ApiProperty } from '@nestjs/swagger';

export class PublicStatsDto {
  @ApiProperty({ example: 12, description: 'Estabelecimentos ativos, com e-mail confirmado' })
  establishments!: number;

  @ApiProperty({ example: 8, description: 'Entidades beneficiárias ativas, com e-mail confirmado' })
  beneficiaryEntities!: number;

  @ApiProperty({ example: 37, description: 'Pedidos com status "Doado"' })
  donations!: number;
}
