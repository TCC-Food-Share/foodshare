import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlertIcon, Loader2Icon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ADMIN_FOODS_QUERY_KEY } from '@/features/admin/foods/admin-foods-api';
import { INSTITUTIONS_QUERY_KEY } from '@/features/admin/institutions/institutions-api';
import {
  ADMIN_ORDERS_QUERY_KEY,
  type AdminOrderRow,
  adminOrdersApi,
  formatOrderQuantity,
} from '@/features/admin/orders/admin-orders-api';
import { ORDER_STATUS } from '@/features/orders/order-status';
import { ApiError } from '@/lib/api';

const CONFIRMATION_WORD = 'EXCLUIR';

interface DeleteOrderPermanentlyDialogProps {
  target: AdminOrderRow | null;
  onClose: () => void;
  onDeleted?: () => void;
}

export function DeleteOrderPermanentlyDialog({
  target,
  onClose,
  onDeleted,
}: DeleteOrderPermanentlyDialogProps) {
  return (
    <Dialog open={target !== null} onOpenChange={(next) => !next && onClose()}>
      {target && (
        <DeleteOrderPermanentlyContent
          key={target.id}
          target={target}
          onClose={onClose}
          onDeleted={onDeleted}
        />
      )}
    </Dialog>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm break-words">{value}</dd>
    </div>
  );
}

function DeleteOrderPermanentlyContent({
  target,
  onClose,
  onDeleted,
}: {
  target: AdminOrderRow;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({ mutationFn: () => adminOrdersApi.remove(target.id) });

  const refreshRelated = () => {
    void queryClient.invalidateQueries({ queryKey: [...ADMIN_ORDERS_QUERY_KEY, 'list'] });
    void queryClient.invalidateQueries({ queryKey: ADMIN_FOODS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: INSTITUTIONS_QUERY_KEY });
  };

  async function confirm() {
    setError(null);
    try {
      await mutation.mutateAsync();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) {
        setError('Pedido não encontrado. Ele já foi excluído.');
        refreshRelated();
      } else {
        setError('Não foi possível excluir. Tente novamente em instantes.');
      }
      return;
    }
    toast.success(`Pedido de "${target.food.name}" excluído permanentemente.`);
    onDeleted?.();
    onClose();
    queryClient.removeQueries({
      queryKey: ADMIN_ORDERS_QUERY_KEY,
      type: 'inactive',
      predicate: (query) => query.queryKey[2] !== 'list',
    });
    refreshRelated();
  }

  const inProgress = target.status === ORDER_STATUS.IN_PROGRESS;

  return (
    <DialogContent
      className="sm:max-w-xl"
      onInteractOutside={(event) => mutation.isPending && event.preventDefault()}
      onEscapeKeyDown={(event) => mutation.isPending && event.preventDefault()}
    >
      <DialogHeader>
        <div className="flex items-center gap-3">
          <div className="bg-destructive/10 flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Trash2Icon className="text-destructive size-[18px]" />
          </div>
          <div className="flex flex-col gap-0.5 text-left">
            <DialogTitle>Excluir permanentemente?</DialogTitle>
            <DialogDescription>Pedido de "{target.food.name}".</DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <dl className="bg-muted/50 grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          <SummaryItem label="Alimento" value={target.food.name} />
          <SummaryItem label="Quantidade" value={formatOrderQuantity(target)} />
          <SummaryItem label="Entidade" value={target.beneficiaryEntity.publicName} />
          <SummaryItem label="Estabelecimento" value={target.establishment.publicName} />
          <SummaryItem label="Status" value={target.status} />
        </dl>

        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription>
            Esta ação não pode ser desfeita. O pedido será apagado de vez e o histórico dele será
            perdido: a entidade e o estabelecimento deixam de vê-lo.
            {inProgress &&
              ` Como o pedido está em andamento, ${formatOrderQuantity(target)} voltam ao estoque do alimento.`}
          </AlertDescription>
        </Alert>

        <div className="flex flex-col gap-2">
          <Label htmlFor="order-deletion-confirmation">
            Para confirmar, digite {CONFIRMATION_WORD}
          </Label>
          <Input
            id="order-deletion-confirmation"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
            disabled={mutation.isPending}
          />
        </div>

        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={() => void confirm()}
          disabled={confirmation !== CONFIRMATION_WORD || mutation.isPending}
        >
          {mutation.isPending ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
          Excluir permanentemente
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
