import { Controller, Get } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { Session } from '@thallesp/nestjs-better-auth';

import { RequireRoles } from '../../auth/require-roles.decorator';
import { ROLE } from '../../auth/roles.constants';
import { EstablishmentDashboardDto } from './establishment-dashboard.dto';
import { EstablishmentDashboardService } from './establishment-dashboard.service';

@ApiTags('Estabelecimentos')
@RequireRoles(ROLE.ESTABLISHMENT)
@Controller('establishments/me/dashboard')
export class EstablishmentDashboardController {
  constructor(private readonly service: EstablishmentDashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Dashboard do estabelecimento',
    description:
      'DT75: resumo do estabelecimento autenticado. Totais (alimentos no feed, pedidos ' +
      'pendentes, em andamento e doados, entidades atendidas e alimentos ativos vencidos), ' +
      'alimentos e pedidos por status, alimentos publicados, pedidos recebidos e doações por ' +
      'mês nos últimos 6 meses (fuso de Brasília), alimentos que vencem em até 3 dias e os ' +
      'pedidos pendentes mais antigos. Ignora registros excluídos logicamente.',
  })
  @ApiOkResponse({ type: EstablishmentDashboardDto })
  @ApiUnauthorizedResponse({ description: 'Requisição sem sessão autenticada válida.' })
  @ApiForbiddenResponse({ description: 'Usuário autenticado sem o papel Estabelecimento.' })
  @ApiNotFoundResponse({ description: 'Nenhum estabelecimento vinculado ao usuário autenticado.' })
  get(@Session() session: UserSession): Promise<EstablishmentDashboardDto> {
    return this.service.get(Number(session.user.id));
  }
}
