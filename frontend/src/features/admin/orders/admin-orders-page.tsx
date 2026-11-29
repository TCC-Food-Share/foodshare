import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { EyeIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { AdminTable } from '@/components/admin-table';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAdminListParams } from '@/features/admin/lists/use-admin-list-params';
import {
  OrderDeletedBadge,
  OrderInstitutionName,
} from '@/features/admin/orders/admin-order-display';
import {
  ADMIN_ORDERS_QUERY_KEY,
  adminOrderPath,
  type AdminOrderRow,
  adminOrdersApi,
  formatOrderQuantity,
} from '@/features/admin/orders/admin-orders-api';
import { DeleteOrderPermanentlyDialog } from '@/features/admin/orders/delete-order-permanently-dialog';
import { ORDER_STATUSES } from '@/features/orders/order-status';
import { OrderStatusBadge } from '@/features/orders/order-status-badge';
import { ORDER_TYPE_LABELS } from '@/features/orders/order-type';
import { formatLocalDate } from '@/lib/format';

const FILTER_KEYS = ['status', 'situation'] as const;
const ALL = 'ALL';

const SITUATION_LABELS = { active: 'Não excluídos', deleted: 'Excluídos' } as const;

export function AdminOrdersPage() {
  const [params, setParams] = useAdminListParams(FILTER_KEYS);
  const [deletionTarget, setDeletionTarget] = useState<AdminOrderRow | null>(null);

  const status = String(params.status ?? ALL);
  const situation = String(params.situation ?? ALL);

  const query = useQuery({
    queryKey: [...ADMIN_ORDERS_QUERY_KEY, 'list', params],
    queryFn: () => adminOrdersApi.list(params),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Pedidos</h1>
        <p className="text-muted-foreground text-sm">
          Pedidos de todas as instituições, em qualquer status
        </p>
      </div>

      <AdminTable<AdminOrderRow>
        columns={[
          {
            key: 'orderDate',
            header: 'Data',
            sortable: true,
            className: 'whitespace-nowrap',
            render: (row) => formatLocalDate(row.orderDate),
          },
          {
            key: 'food',
            header: 'Alimento',
            sortable: true,
            className: 'max-w-48 whitespace-normal break-words',
            render: (row) => row.food.name,
          },
          {
            key: 'quantity',
            header: 'Quantidade',
            sortable: true,
            className: 'whitespace-nowrap',
            render: formatOrderQuantity,
          },
          {
            key: 'type',
            header: 'Tipo',
            render: (row) => ORDER_TYPE_LABELS[row.type],
          },
          {
            key: 'status',
            header: 'Status',
            sortable: true,
            render: (row) => <OrderStatusBadge status={row.status} />,
          },
          {
            key: 'beneficiaryEntity',
            header: 'Entidade',
            sortable: true,
            className: 'max-w-48 whitespace-normal break-words',
            render: (row) => (
              <OrderInstitutionName institution={row.beneficiaryEntity} kind="BENEFICIARY_ENTITY" />
            ),
          },
          {
            key: 'establishment',
            header: 'Estabelecimento',
            sortable: true,
            className: 'max-w-48 whitespace-normal break-words',
            render: (row) => (
              <OrderInstitutionName institution={row.establishment} kind="ESTABLISHMENT" />
            ),
          },
          {
            key: 'deleted',
            header: 'Situação',
            render: (row) =>
              row.deleted ? (
                <OrderDeletedBadge />
              ) : (
                <span className="text-muted-foreground">Não excluído</span>
              ),
          },
        ]}
        result={query.data}
        isLoading={query.isLoading}
        isError={query.isError}
        params={params}
        onParamsChange={setParams}
        searchPlaceholder="Buscar por alimento, entidade, estabelecimento ou data..."
        itemLabel="pedidos"
        toolbar={
          <>
            <Select
              value={status}
              onValueChange={(value) =>
                setParams({ ...params, status: value === ALL ? undefined : value, page: 1 })
              }
            >
              <SelectTrigger className="w-full sm:w-44" aria-label="Filtrar por status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os status</SelectItem>
                {ORDER_STATUSES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={situation}
              onValueChange={(value) =>
                setParams({ ...params, situation: value === ALL ? undefined : value, page: 1 })
              }
            >
              <SelectTrigger className="w-full sm:w-44" aria-label="Filtrar por situação">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as situações</SelectItem>
                <SelectItem value="active">{SITUATION_LABELS.active}</SelectItem>
                <SelectItem value="deleted">{SITUATION_LABELS.deleted}</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
        rowActions={(row) => (
          <>
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-foreground size-8"
            >
              <Link
                to={adminOrderPath(row.id)}
                aria-label={`Ver pedido de ${row.food.name}`}
                title="Ver"
              >
                <EyeIcon />
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive size-8"
              aria-label={`Excluir permanentemente o pedido de ${row.food.name}`}
              title="Excluir permanentemente"
              onClick={() => setDeletionTarget(row)}
            >
              <Trash2Icon />
            </Button>
          </>
        )}
      />

      <DeleteOrderPermanentlyDialog
        target={deletionTarget}
        onClose={() => setDeletionTarget(null)}
      />
    </div>
  );
}
