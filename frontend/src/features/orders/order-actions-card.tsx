import { CircleXIcon, TriangleAlertIcon } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Role } from '@/features/auth/auth-context';
import { OrderActionDialog } from '@/features/orders/order-action-dialog';
import {
  availableActions,
  insufficientStock,
  ORDER_ACTIONS,
  type OrderAction,
  situationText,
} from '@/features/orders/order-actions';
import { OrderCancelDialog } from '@/features/orders/order-cancel-dialog';
import { OPEN_ORDER_STATUSES, ORDER_STATUS } from '@/features/orders/order-status';
import type { OrderDetail } from '@/features/orders/orders-api';
import type { ActionOutcome } from '@/features/orders/use-order-action';
import { formatQuantity } from '@/lib/format';

interface OrderActionsCardProps {
  order: OrderDetail;
  role: Role | null;
  onNotFound: () => void;
}

export function OrderActionsCard({ order, role, onNotFound }: OrderActionsCardProps) {
  const actions = availableActions(role, order.status.name);
  const [action, setAction] = useState<OrderAction>('accept');
  const [open, setOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const focusCardOnClose = useRef(false);

  const lowStock = actions.includes('accept') && insufficientStock(order);
  // RF26: both parties may cancel while the order is open.
  const canCancel =
    (role === 'establishment' || role === 'beneficiary') &&
    OPEN_ORDER_STATUSES.includes(order.status.name);
  const hasActions = actions.length > 0 || canCancel;
  const unit = order.food.quantityUnit;

  function openDialog(next: OrderAction, opener: HTMLButtonElement) {
    openerRef.current = opener;
    setAction(next);
    setOpen(true);
  }

  function openCancelDialog(opener: HTMLButtonElement) {
    openerRef.current = opener;
    setCancelOpen(true);
  }

  function handleFinished(outcome: Exclude<ActionOutcome, 'retry'>) {
    focusCardOnClose.current = outcome !== 'not-found';
    setOpen(false);
    setCancelOpen(false);
    if (outcome === 'not-found') onNotFound();
  }

  // The buttons are not a Radix `DialogTrigger`, so on close Radix would leave focus on <body>.
  function handleCloseAutoFocus(event: Event) {
    event.preventDefault();
    const target = focusCardOnClose.current ? cardRef.current : openerRef.current;
    focusCardOnClose.current = false;
    target?.focus();
  }

  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      className="border-border bg-card focus-visible:ring-ring/50 flex flex-col gap-4 rounded-lg border p-6 outline-none focus-visible:ring-[3px]"
    >
      <h2 className="text-foreground text-lg font-semibold">
        {hasActions ? 'Ações do pedido' : 'Situação do pedido'}
      </h2>
      <p className="text-muted-foreground text-sm leading-relaxed">{situationText(role, order)}</p>

      {order.status.name === ORDER_STATUS.CANCELLED && order.cancellationReason && (
        <p className="text-sm">
          <span className="text-muted-foreground">Motivo: </span>
          <span className="text-foreground font-medium">{order.cancellationReason.name}</span>
        </p>
      )}

      {lowStock && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle className="line-clamp-none">Estoque insuficiente para aceitar</AlertTitle>
          <AlertDescription>
            <p>
              Disponível: {formatQuantity(order.food.quantity)} {unit}. Pedido:{' '}
              {formatQuantity(order.quantity)} {unit}. Você ainda pode rejeitar o pedido.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {actions.length > 0 && (
        <div className="flex flex-col gap-2">
          {actions.map((item) => (
            <Button
              key={item}
              variant={item === 'reject' ? 'outline' : 'default'}
              className={
                item === 'reject'
                  ? 'text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive'
                  : undefined
              }
              disabled={item === 'accept' && lowStock}
              onClick={(event) => openDialog(item, event.currentTarget)}
            >
              {ORDER_ACTIONS[item].label}
            </Button>
          ))}
        </div>
      )}

      {canCancel &&
        (actions.length > 0 ? (
          <div className="border-border flex flex-col items-start gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-muted-foreground text-xs">
              Precisa encerrar o pedido? O cancelamento pede um motivo.
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive -ml-2 sm:ml-0"
              onClick={(event) => openCancelDialog(event.currentTarget)}
            >
              <CircleXIcon />
              Cancelar pedido
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            className="text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
            onClick={(event) => openCancelDialog(event.currentTarget)}
          >
            <CircleXIcon />
            Cancelar pedido
          </Button>
        ))}

      <OrderActionDialog
        order={order}
        action={action}
        open={open}
        onOpenChange={setOpen}
        onFinished={handleFinished}
        onCloseAutoFocus={handleCloseAutoFocus}
      />

      <OrderCancelDialog
        order={order}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onFinished={handleFinished}
        onCloseAutoFocus={handleCloseAutoFocus}
      />
    </section>
  );
}
