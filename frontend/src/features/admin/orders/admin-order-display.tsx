import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import type { AdminOrderInstitution } from '@/features/admin/orders/admin-orders-api';

type InstitutionKind = 'ESTABLISHMENT' | 'BENEFICIARY_ENTITY';

const DELETED_LABELS: Record<InstitutionKind, string> = {
  ESTABLISHMENT: 'Estabelecimento excluído',
  BENEFICIARY_ENTITY: 'Entidade excluída',
};

export function OrderInstitutionName({
  institution,
  kind,
  to,
}: {
  institution: AdminOrderInstitution;
  kind: InstitutionKind;
  to?: string;
}) {
  const name = to ? (
    <Link to={to} className="font-medium underline-offset-4 hover:underline">
      {institution.publicName}
    </Link>
  ) : (
    <span className={institution.deleted ? 'font-medium' : undefined}>
      {institution.publicName}
    </span>
  );
  if (!institution.deleted) return name;
  return (
    <span className="text-destructive flex flex-col">
      {name}
      <span className="text-xs">{DELETED_LABELS[kind]}</span>
    </span>
  );
}

export function OrderDeletedBadge() {
  return <Badge variant="destructive">Excluído</Badge>;
}
