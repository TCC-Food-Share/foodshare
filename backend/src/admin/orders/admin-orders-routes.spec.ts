import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@thallesp/nestjs-better-auth', () => ({
  Session: () => () => undefined,
}));

import { BadRequestException, ParseIntPipe, RequestMethod, ValidationPipe } from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { ROLE } from '../../auth/roles.constants';
import { ROLES_KEY } from '../../auth/roles.guard';
import { OrdersController } from '../../orders/orders.controller';
import { ListAdminOrdersQueryDto } from './admin-order.dto';
import { AdminOrdersController } from './admin-orders.controller';

type Handler = (...args: never[]) => unknown;
const meta = (key: string, target: object): unknown => Reflect.getMetadata(key, target);
const route = (handler: unknown) => [
  meta(METHOD_METADATA, handler as Handler),
  meta(PATH_METADATA, handler as Handler),
];

describe('admin orders routes', () => {
  const { prototype } = AdminOrdersController;

  it('lives under /admin/orders and requires the Administrator role', () => {
    expect(meta(PATH_METADATA, AdminOrdersController)).toBe('admin/orders');
    expect(meta(ROLES_KEY, AdminOrdersController)).toEqual([ROLE.ADMINISTRATOR]);
  });

  it('exposes only list, detail and the permanent deletion', () => {
    expect(route(prototype.list)).toEqual([RequestMethod.GET, '/']);
    expect(route(prototype.get)).toEqual([RequestMethod.GET, ':id']);
    expect(route(prototype.remove)).toEqual([RequestMethod.DELETE, ':id']);
    expect(meta(HTTP_CODE_METADATA, prototype.remove as Handler)).toBe(204);

    const handlers = Object.getOwnPropertyNames(prototype).filter((name) => name !== 'constructor');
    expect(handlers.sort()).toEqual(['get', 'list', 'remove']);
  });

  it('keeps the status routes of the institutions closed to the administrator', () => {
    expect(meta(ROLES_KEY, OrdersController)).not.toContain(ROLE.ADMINISTRATOR);
  });

  it('rejects a non-numeric id with 400', async () => {
    await expect(
      new ParseIntPipe().transform('abc', { type: 'param', data: 'id' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('list query', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const run = (value: unknown) =>
      pipe.transform(value, { type: 'query', metatype: ListAdminOrdersQueryDto });

    it.each([
      ['sort=password', { sort: 'password' }],
      ['pageSize=30', { pageSize: '30' }],
      ['the food status Ativo', { status: 'Ativo' }],
      ['an unknown situation', { situation: 'archived' }],
    ])('rejects %s', async (_label, query) => {
      await expect(run(query)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts the filters and sorting by entity', async () => {
      await expect(
        run({
          status: 'Em andamento',
          situation: 'deleted',
          sort: 'beneficiaryEntity',
          order: 'desc',
          pageSize: '20',
        }),
      ).resolves.toMatchObject({ status: 'Em andamento', situation: 'deleted', pageSize: 20 });
    });
  });
});
