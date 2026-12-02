import { useQuery } from '@tanstack/react-query';
import {
  AppleIcon,
  CalendarClockIcon,
  ChevronRightIcon,
  ClockIcon,
  HandHeartIcon,
  InboxIcon,
  PackageCheckIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from 'recharts';

import {
  monthLabel,
  numberFormat,
  SERIES_BLUE,
  SERIES_ORANGE,
} from '@/components/dashboard/dashboard-format';
import {
  ChartCard,
  DashboardSkeleton,
  StatTile,
  StatusBars,
} from '@/components/dashboard/dashboard-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { useAuth } from '@/features/auth/use-auth';
import {
  daysUntil,
  expirationLabel,
  expiresSoonLabel,
  waitingLabel,
} from '@/features/dashboard/dashboard-dates';
import {
  type EstablishmentDashboard,
  getEstablishmentDashboard,
} from '@/features/dashboard/establishment-dashboard-api';
import { FoodStatusBadge } from '@/features/foods/food-status-badge';
import { ORDER_STATUS } from '@/features/orders/order-status';
import { cn } from '@/lib/cn';
import { formatQuantity } from '@/lib/format';

const ordersConfig = {
  orders: { label: 'Pedidos recebidos', theme: SERIES_BLUE },
  donations: { label: 'Doados', theme: SERIES_ORANGE },
} satisfies ChartConfig;

const foodsPublishedConfig = {
  foods: { label: 'Alimentos publicados', theme: SERIES_BLUE },
} satisfies ChartConfig;

const plural = (count: number, one: string, many: string) =>
  `${numberFormat.format(count)} ${count === 1 ? one : many}`;

function AttentionBanner({
  icon: Icon,
  children,
  to,
  action,
}: {
  icon: typeof TriangleAlertIcon;
  children: ReactNode;
  to: string;
  action: string;
}) {
  return (
    <Card className="border-warning/40 bg-warning/5 py-4">
      <CardContent className="flex flex-wrap items-center gap-3 px-5">
        <Icon className="text-warning size-5 shrink-0" />
        <span className="flex-1 text-sm">{children}</span>
        <Button variant="outline" size="sm" asChild>
          <Link to={to}>{action}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function EmptyList({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <InboxIcon className="text-muted-foreground size-8" />
      <p className="text-muted-foreground text-sm">{children}</p>
    </div>
  );
}

function ListLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="hover:bg-accent -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors"
    >
      {children}
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
    </Link>
  );
}

function DashboardContent({ data }: { data: EstablishmentDashboard }) {
  const { totals } = data;
  const monthly = data.monthly.map((month) => ({ ...month, label: monthLabel(month.month) }));
  const ordersByStatus = [
    { status: 'Pendente', total: data.orders.pending },
    { status: 'Em andamento', total: data.orders.inProgress },
    { status: 'Doado', total: data.orders.donated },
    { status: 'Rejeitado', total: data.orders.rejected },
    { status: 'Cancelado', total: data.orders.cancelled },
  ];
  const foodsByStatus = [
    { status: 'Ativo', total: data.foods.active },
    { status: 'Reservado', total: data.foods.reserved },
    { status: 'Inativo', total: data.foods.inactive },
  ];

  return (
    <div className="flex flex-col gap-6">
      {(totals.pendingOrders > 0 || totals.expiredActiveFoods > 0) && (
        <div className="flex flex-col gap-3">
          {totals.pendingOrders > 0 && (
            <AttentionBanner
              icon={ClockIcon}
              to={`/pedidos?status=${encodeURIComponent(ORDER_STATUS.PENDING)}`}
              action="Responder pedidos"
            >
              {totals.pendingOrders === 1
                ? '1 pedido aguarda sua resposta.'
                : `${numberFormat.format(totals.pendingOrders)} pedidos aguardam sua resposta.`}{' '}
              Pedidos sem resposta expiram em 7 dias.
            </AttentionBanner>
          )}
          {totals.expiredActiveFoods > 0 && (
            <AttentionBanner
              icon={TriangleAlertIcon}
              to="/meus-alimentos?status=Ativo"
              action="Ver alimentos"
            >
              {totals.expiredActiveFoods === 1
                ? '1 alimento ativo está vencido e fora do feed.'
                : `${numberFormat.format(totals.expiredActiveFoods)} alimentos ativos estão vencidos e fora do feed.`}{' '}
              Atualize a validade ou desative.
            </AttentionBanner>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={AppleIcon}
          label="Alimentos no feed"
          value={totals.availableFoods}
          hint="Visíveis para as entidades agora"
        />
        <StatTile
          icon={ClockIcon}
          label="Pedidos pendentes"
          value={totals.pendingOrders}
          hint="Aguardando sua resposta"
        />
        <StatTile
          icon={PackageCheckIcon}
          label="Em andamento"
          value={totals.inProgressOrders}
          hint="Aceitos, aguardando retirada"
        />
        <StatTile
          icon={HandHeartIcon}
          label="Doações concluídas"
          value={totals.donatedOrders}
          hint={`Para ${plural(totals.beneficiariesServed, 'entidade', 'entidades')}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Pedidos aguardando resposta"
          description="Os mais antigos primeiro"
          action={
            totals.pendingOrders > data.waitingOrders.length ? (
              <Button variant="ghost" size="sm" asChild>
                <Link to={`/pedidos?status=${encodeURIComponent(ORDER_STATUS.PENDING)}`}>
                  Ver todos
                </Link>
              </Button>
            ) : undefined
          }
        >
          {data.waitingOrders.length === 0 ? (
            <EmptyList>Nenhum pedido aguardando resposta.</EmptyList>
          ) : (
            <ul className="flex flex-col">
              {data.waitingOrders.map((order) => {
                const expires = expiresSoonLabel(order.daysWaiting);
                return (
                  <li key={order.id}>
                    <ListLink to={`/pedidos/${order.id}`}>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">
                          {order.foodName} · {formatQuantity(order.quantity)} {order.unit}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {order.beneficiaryName}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end">
                        <span className="text-muted-foreground text-xs">
                          {waitingLabel(order.daysWaiting)}
                        </span>
                        {expires && (
                          <span className="text-warning text-xs font-medium">{expires}</span>
                        )}
                      </div>
                    </ListLink>
                  </li>
                );
              })}
            </ul>
          )}
        </ChartCard>

        <ChartCard
          title="Vencendo em breve"
          description="Alimentos ativos ou reservados que vencem em até 3 dias"
        >
          {data.expiringFoods.length === 0 ? (
            <EmptyList>Nenhum alimento vence nos próximos 3 dias.</EmptyList>
          ) : (
            <ul className="flex flex-col">
              {data.expiringFoods.map((food) => (
                <li key={food.id}>
                  <ListLink to={`/alimentos/${food.id}`}>
                    <CalendarClockIcon className="text-muted-foreground size-4 shrink-0" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{food.name}</span>
                      <span className="text-muted-foreground text-xs">
                        {formatQuantity(food.quantity)} {food.unit}
                      </span>
                    </div>
                    <FoodStatusBadge status={food.status} />
                    <span
                      className={cn(
                        'w-24 shrink-0 text-right text-xs',
                        daysUntil(food.expirationDate) <= 1
                          ? 'text-warning font-medium'
                          : 'text-muted-foreground',
                      )}
                    >
                      {expirationLabel(food.expirationDate)}
                    </span>
                  </ListLink>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>

        <ChartCard
          title="Pedidos e doações"
          description="Pedidos recebidos por mês e quantos foram doados"
        >
          <ChartContainer config={ordersConfig} className="aspect-auto h-64 w-full">
            <LineChart data={monthly} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
              <ChartTooltip
                content={<ChartTooltipContent indicator="line" className="min-w-44" />}
              />
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
              <Line
                dataKey="orders"
                type="monotone"
                stroke="var(--color-orders)"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 5 }}
              />
              <Line
                dataKey="donations"
                type="monotone"
                stroke="var(--color-donations)"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard title="Alimentos publicados" description="Alimentos cadastrados por mês">
          <ChartContainer config={foodsPublishedConfig} className="aspect-auto h-64 w-full">
            <BarChart data={monthly} margin={{ top: 20 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis hide allowDecimals={false} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator />} />
              <Bar dataKey="foods" fill="var(--color-foods)" radius={[4, 4, 0, 0]} maxBarSize={36}>
                <LabelList
                  dataKey="foods"
                  position="top"
                  offset={6}
                  className="fill-foreground"
                  fontSize={12}
                />
              </Bar>
            </BarChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard title="Pedidos por status" description="Todos os pedidos recebidos">
          <StatusBars data={ordersByStatus} />
        </ChartCard>

        <ChartCard title="Alimentos por status" description="Situação atual dos seus alimentos">
          <StatusBars data={foodsByStatus} />
        </ChartCard>
      </div>
    </div>
  );
}

export function EstablishmentDashboardPage() {
  const { user } = useAuth();
  const firstName = user?.name.trim().split(/\s+/)[0];
  const query = useQuery({
    queryKey: ['establishment', 'dashboard'],
    queryFn: getEstablishmentDashboard,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName ? `Olá, ${firstName}` : 'Olá'}
        </h1>
        <p className="text-muted-foreground text-sm">
          Acompanhe seus alimentos, os pedidos recebidos e as doações.
        </p>
      </div>

      {query.isLoading && <DashboardSkeleton />}
      {query.isError && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-foreground font-medium">
            Não foi possível carregar o resumo. Tente novamente mais tarde.
          </p>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Tentar novamente
          </Button>
        </div>
      )}
      {query.data && <DashboardContent data={query.data} />}
    </div>
  );
}
