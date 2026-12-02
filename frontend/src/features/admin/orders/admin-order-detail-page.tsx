import { useQuery } from '@tanstack/react-query';
import { ArrowLeftIcon, CircleAlertIcon, Trash2Icon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminFoodPath } from '@/features/admin/foods/admin-foods-api';
import { institutionPath } from '@/features/admin/institutions/institution-kind';
import {
  OrderDeletedBadge,
  OrderInstitutionName,
} from '@/features/admin/orders/admin-order-display';
import {
  ADMIN_CANCELLED_BY_LABELS,
  ADMIN_ORDERS_PATH,
  ADMIN_ORDERS_QUERY_KEY,
  type AdminOrderDetail,
  adminOrdersApi,
  formatOrderQuantity,
} from '@/features/admin/orders/admin-orders-api';
import { DeleteOrderPermanentlyDialog } from '@/features/admin/orders/delete-order-permanently-dialog';
import { ORDER_STATUS } from '@/features/orders/order-status';
import { OrderStatusBadge } from '@/features/orders/order-status-badge';
import { ORDER_TYPE_LABELS } from '@/features/orders/order-type';
import { ApiError } from '@/lib/api';
import { formatAdminId, formatLocalDateTime } from '@/lib/format';

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm break-words">{value || '—'}</dd>
    </div>
  );
}

function NotFoundOrder() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-start gap-4">
      <Alert>
        <CircleAlertIcon />
        <AlertDescription>
          Pedido não encontrado. Ele pode ter sido excluído permanentemente.
        </AlertDescription>
      </Alert>
      <Button asChild variant="outline">
        <Link to={ADMIN_ORDERS_PATH}>
          <ArrowLeftIcon />
          Voltar para pedidos
        </Link>
      </Button>
    </div>
  );
}

function deletionNotice(order: AdminOrderDetail): string | null {
  const parts = [
    order.deleted && 'este pedido foi excluído logicamente',
    order.beneficiaryEntity.deleted &&
      `a entidade "${order.beneficiaryEntity.publicName}" foi excluída`,
    order.establishment.deleted &&
      `o estabelecimento "${order.establishment.publicName}" foi excluído`,
  ].filter((part): part is string => Boolean(part));
  if (parts.length === 0) return null;
  const text = parts.join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function AdminOrderDetailPage() {
  const navigate = useNavigate();
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const [deleting, setDeleting] = useState(false);

  const query = useQuery({
    queryKey: [...ADMIN_ORDERS_QUERY_KEY, 'detail', id],
    queryFn: () => adminOrdersApi.get(id),
    enabled: valid,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (!valid) return <Navigate to={ADMIN_ORDERS_PATH} replace />;

  if (query.isLoading) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (query.error instanceof ApiError && query.error.status === 404) return <NotFoundOrder />;

  if (query.isError || !query.data) {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertDescription>Não foi possível carregar o pedido.</AlertDescription>
      </Alert>
    );
  }

  const order = query.data;
  const notice = deletionNotice(order);
  const cancelled = order.status === ORDER_STATUS.CANCELLED;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link to={ADMIN_ORDERS_PATH}>
          <ArrowLeftIcon />
          Pedidos
        </Link>
      </Button>

      {notice && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-muted-foreground text-sm">Pedido {formatAdminId(order.id)}</span>
            <h1 className="text-xl font-semibold">
              <Link
                to={adminFoodPath(order.food.id)}
                className="underline-offset-4 hover:underline"
              >
                {order.food.name}
              </Link>
            </h1>
            <span className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.status} />
              {order.deleted && <OrderDeletedBadge />}
            </span>
          </div>
          <Button
            type="button"
            variant="destructive"
            className="self-start sm:self-center"
            onClick={() => setDeleting(true)}
          >
            <Trash2Icon />
            Excluir permanentemente
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Dados do pedido</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3">
              <Field label="Data do pedido" value={formatLocalDateTime(order.orderDate)} />
              <Field label="Categoria" value={order.food.category} />
              <Field label="Quantidade" value={formatOrderQuantity(order)} />
              <Field label="Unidade de medida" value={order.measurementUnit.name} />
              <Field label="Tipo" value={ORDER_TYPE_LABELS[order.type]} />
              <Field
                label="Aceito em"
                value={order.acceptedAt && formatLocalDateTime(order.acceptedAt)}
              />
              <Field
                label="Quantidade atualizada em"
                value={order.quantityUpdatedAt && formatLocalDateTime(order.quantityUpdatedAt)}
              />
              <Field label="Exclusão lógica" value={order.deleted ? 'Excluído' : 'Não excluído'} />
            </dl>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Instituições</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3">
                <Field
                  label="Entidade solicitante"
                  value={
                    <OrderInstitutionName
                      institution={order.beneficiaryEntity}
                      kind="BENEFICIARY_ENTITY"
                      to={institutionPath('BENEFICIARY_ENTITY', order.beneficiaryEntity.id)}
                    />
                  }
                />
                <Field label="Razão social" value={order.beneficiaryEntity.companyName} />
                <Field
                  label="Estabelecimento doador"
                  value={
                    <OrderInstitutionName
                      institution={order.establishment}
                      kind="ESTABLISHMENT"
                      to={institutionPath('ESTABLISHMENT', order.establishment.id)}
                    />
                  }
                />
                <Field label="Razão social" value={order.establishment.companyName} />
              </dl>
            </CardContent>
          </Card>

          {cancelled && (
            <Card>
              <CardHeader>
                <CardTitle>Cancelamento</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-3">
                  <Field label="Motivo" value={order.cancellationReason} />
                  <Field
                    label="Cancelado por"
                    value={order.cancelledBy && ADMIN_CANCELLED_BY_LABELS[order.cancelledBy]}
                  />
                </dl>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <DeleteOrderPermanentlyDialog
        target={deleting ? order : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => void navigate(ADMIN_ORDERS_PATH, { replace: true })}
      />
    </div>
  );
}
