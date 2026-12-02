import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowAnonymous } from '@thallesp/nestjs-better-auth';

import { PublicStatsDto } from './stats.dto';
import { STATS_CACHE_SECONDS, StatsService } from './stats.service';

@ApiTags('Geral')
@Controller('stats')
export class StatsController {
  constructor(private readonly service: StatsService) {}

  @Get()
  @AllowAnonymous()
  @Header('Cache-Control', `public, max-age=${STATS_CACHE_SECONDS}`)
  @ApiOperation({
    summary: 'Números públicos da plataforma',
    description:
      'DT73: contagens agregadas mostradas na tela de login, sem autenticação. Os valores ficam ' +
      'em cache por 5 minutos.',
  })
  @ApiOkResponse({ type: PublicStatsDto })
  get(): Promise<PublicStatsDto> {
    return this.service.get();
  }
}
