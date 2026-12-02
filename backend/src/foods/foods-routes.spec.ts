import { describe, expect, it, jest } from '@jest/globals';

jest.mock('@thallesp/nestjs-better-auth', () => ({
  Session: () => () => undefined,
}));

import { ROLE } from '../auth/roles.constants';
import { ROLES_KEY } from '../auth/roles.guard';
import { FoodsController } from './foods.controller';

const roles = (target: object): unknown => Reflect.getMetadata(ROLES_KEY, target);

describe('foods routes', () => {
  const { prototype } = FoodsController;

  it('keeps the feed listing closed to the establishment (DT71)', () => {
    expect(roles(prototype.list)).toEqual([ROLE.BENEFICIARY_ENTITY]);
  });

  it('keeps the food detail open to both institutions', () => {
    expect(roles(prototype.getById)).toBeUndefined();
    expect(roles(FoodsController)).toEqual([ROLE.ESTABLISHMENT, ROLE.BENEFICIARY_ENTITY]);
  });
});
