import { Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiUnauthorizedResponse } from '@nestjs/swagger';

import { AdminController } from '../../auth/admin-controller.decorator';
import { AdminDashboardDto } from './admin-dashboard.dto';
import { AdminDashboardService } from './admin-dashboard.service';

@AdminController('dashboard')
export class AdminDashboardController {
  constructor(private readonly service: AdminDashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Dashboard do painel',
    description:
      'DT72: totais de cadastros, alimentos e pedidos por status (incluindo os excluídos ' +
      'logicamente), cadastros, publicações, pedidos e doações por mês nos últimos 6 meses ' +
      '(fuso de Brasília) e as últimas ações auditadas do painel. Somente leitura.',
  })
  @ApiOkResponse({ type: AdminDashboardDto })
  @ApiUnauthorizedResponse({ description: 'Requisição sem sessão autenticada válida.' })
  get(): Promise<AdminDashboardDto> {
    return this.service.get();
  }
}
