import { Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UserSession } from '@thallesp/nestjs-better-auth';
import { Session } from '@thallesp/nestjs-better-auth';

import { AdminController } from '../../auth/admin-controller.decorator';
import { sessionAdministrator } from '../lists/common/session-administrator';
import {
  AdminOrderDetailDto,
  ListAdminOrdersQueryDto,
  PaginatedAdminOrdersDto,
} from './admin-order.dto';
import { AdminOrdersService } from './admin-orders.service';

const UNAUTHORIZED = 'Requisição sem sessão autenticada válida.';
const NOT_FOUND = 'Nenhum pedido com esse identificador.';

@AdminController('orders')
export class AdminOrdersController {
  constructor(private readonly service: AdminOrdersService) {}

  @Get()
  @ApiOperation({
    summary: 'Pedidos (painel)',
    description:
      'RF55, DT63: todos os pedidos, em qualquer status, inclusive os excluídos logicamente e os ' +
      'de instituições excluídas. `search` casa sem acento o nome do alimento, a razão social e o ' +
      'nome fantasia da entidade e do estabelecimento e a data do pedido em dd/mm/aaaa (fuso de ' +
      'Brasília). Sem `sort`, a ordem é a data do pedido mais recente primeiro.',
  })
  @ApiOkResponse({ type: PaginatedAdminOrdersDto })
  @ApiBadRequestResponse({ description: 'Parâmetros de busca inválidos.' })
  @ApiUnauthorizedResponse({ description: UNAUTHORIZED })
  list(@Query() query: ListAdminOrdersQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Detalhe do pedido (painel)',
    description:
      'RF56, DT64: qualquer pedido, em qualquer status, excluído ou não, somente leitura, com o ' +
      'campo deletado de cada instituição e o motivo e o autor do cancelamento. Sem contatos, ' +
      'endereço ou dados pessoais. O administrador nunca altera o status de um pedido (RN13).',
  })
  @ApiOkResponse({ type: AdminOrderDetailDto })
  @ApiBadRequestResponse({ description: 'Identificador inválido.' })
  @ApiUnauthorizedResponse({ description: UNAUTHORIZED })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  get(@Param('id', ParseIntPipe) id: number): Promise<AdminOrderDetailDto> {
    return this.service.get(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclusão permanente de pedido pelo painel',
    description:
      'RF54, DT61: apaga de vez o pedido, em qualquer status, numa transação. Pedido ' +
      '`Em andamento` devolve a quantidade ao estoque como no cancelamento (RN09, DT32), salvo ' +
      'alimento excluído (DT27). Nenhum pedido muda de status (RN13). Auditado.',
  })
  @ApiNoContentResponse({ description: 'Pedido apagado.' })
  @ApiBadRequestResponse({ description: 'Identificador inválido.' })
  @ApiUnauthorizedResponse({ description: UNAUTHORIZED })
  @ApiNotFoundResponse({ description: NOT_FOUND })
  remove(@Session() session: UserSession, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(sessionAdministrator(session), id);
  }
}
