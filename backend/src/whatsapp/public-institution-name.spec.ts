import { describe, expect, it } from '@jest/globals';

import { publicInstitutionName } from './public-institution-name';

describe('publicInstitutionName', () => {
  it('usa o nome fantasia quando existe', () => {
    expect(
      publicInstitutionName({ tradeName: 'Padaria Pão Bom', companyName: 'Pão Bom Ltda' }),
    ).toBe('Padaria Pão Bom');
  });

  it('usa a razão social sem nome fantasia', () => {
    expect(publicInstitutionName({ tradeName: null, companyName: 'Pão Bom Ltda' })).toBe(
      'Pão Bom Ltda',
    );
  });
});
