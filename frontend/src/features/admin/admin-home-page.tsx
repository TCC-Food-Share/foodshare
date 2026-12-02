import { useQuery } from '@tanstack/react-query';
import {
  AppleIcon,
  Building2Icon,
  HandHeartIcon,
  HeartHandshakeIcon,
  HistoryIcon,
  LightbulbIcon,
} from 'lucide-react';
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
import {
  type AdminDashboard,
  getAdminDashboard,
} from '@/features/admin/dashboard/admin-dashboard-api';
import { actionDescription } from '@/features/admin/dashboard/dashboard-labels';
import { useAuth } from '@/features/auth/use-auth';
import { formatLocalDateTime } from '@/lib/format';

const signUpsConfig = {
  establishments: { label: 'Estabelecimentos', theme: SERIES_BLUE },
  beneficiaryEntities: { label: 'Entidades', theme: SERIES_ORANGE },
} satisfies ChartConfig;

const ordersConfig = {
  orders: { label: 'Pedidos feitos', theme: SERIES_BLUE },
  donations: { label: 'Doados', theme: SERIES_ORANGE },
} satisfies ChartConfig;

const foodsPublishedConfig = {
  foods: { label: 'Alimentos publicados', theme: SERIES_BLUE },
} satisfies ChartConfig;

function DashboardContent({ data }: { data: AdminDashboard }) {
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
    { status: 'Excluído', total: data.foods.deleted },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          icon={Building2Icon}
          label="Estabelecimentos"
          value={data.totals.establishments}
        />
        <StatTile
          icon={HeartHandshakeIcon}
          label="Entidades"
          value={data.totals.beneficiaryEntities}
        />
        <StatTile
          icon={AppleIcon}
          label="Alimentos no feed"
          value={data.totals.availableFoods}
          hint="Ativos, dentro da validade e com saldo"
        />
        <StatTile icon={HandHeartIcon} label="Doações concluídas" value={data.orders.donated} />
      </div>

      {data.totals.pendingSuggestions > 0 && (
        <Card className="py-4">
          <CardContent className="flex flex-wrap items-center gap-3 px-5">
            <LightbulbIcon className="text-primary size-5" />
            <span className="flex-1 text-sm">
              {data.totals.pendingSuggestions === 1
                ? '1 sugestão aguarda análise.'
                : `${numberFormat.format(data.totals.pendingSuggestions)} sugestões aguardam análise.`}
            </span>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/sugestoes">Ver sugestões</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard title="Novos cadastros" description="Instituições cadastradas por mês">
          <ChartContainer config={signUpsConfig} className="aspect-auto h-64 w-full">
            <BarChart data={monthly} barGap={2}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
              <Bar
                dataKey="establishments"
                fill="var(--color-establishments)"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="beneficiaryEntities"
                fill="var(--color-beneficiaryEntities)"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title="Pedidos e doações"
          description="Pedidos feitos por mês e quantos foram doados"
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

        <ChartCard
          title="Pedidos por status"
          description="Todos os pedidos, inclusive os excluídos"
        >
          <StatusBars data={ordersByStatus} />
        </ChartCard>

        <ChartCard title="Alimentos publicados" description="Alimentos cadastrados por mês">
          <ChartContainer config={foodsPublishedConfig} className="aspect-auto h-56 w-full">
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

        <ChartCard title="Alimentos por status" description="Situação atual de todos os alimentos">
          <StatusBars data={foodsByStatus} />
        </ChartCard>

        <ChartCard title="Ações recentes" description="Últimas alterações feitas no painel">
          {data.recentActions.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              Nenhuma ação registrada ainda.
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.recentActions.map((action) => (
                <li key={action.id} className="flex items-start gap-3 py-2.5">
                  <HistoryIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div className="flex min-w-0 flex-col">
                    <span className="text-sm">
                      <span className="font-medium">
                        {action.administratorName ?? 'Administrador removido'}
                      </span>{' '}
                      {actionDescription(action)}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {formatLocalDateTime(action.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

export function AdminHomePage() {
  const { user } = useAuth();
  const firstName = user?.name.trim().split(/\s+/)[0];
  const query = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: getAdminDashboard });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName ? `Olá, ${firstName}` : 'Olá'}
        </h1>
        <p className="text-muted-foreground text-sm">
          Visão geral dos cadastros e da atividade na plataforma.
        </p>
      </div>

      {query.isLoading && <DashboardSkeleton />}
      {query.isError && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-foreground font-medium">
            Não foi possível carregar o dashboard. Tente novamente mais tarde.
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
