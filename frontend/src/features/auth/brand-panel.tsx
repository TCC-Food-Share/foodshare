import { useQuery } from '@tanstack/react-query';

import logoUrl from '@/assets/logo-foodshare.png';
import { getPublicStats } from '@/features/auth/public-stats-api';

const numberFormat = new Intl.NumberFormat('pt-BR');

function PlatformStats() {
  const query = useQuery({
    queryKey: ['public-stats'],
    queryFn: getPublicStats,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (query.isError) return null;

  const stats = [
    { value: query.data?.establishments, label: 'Estabelecimentos' },
    { value: query.data?.beneficiaryEntities, label: 'Entidades parceiras' },
    { value: query.data?.donations, label: 'Doações feitas' },
  ];

  return (
    <dl className="flex gap-10" aria-busy={query.isLoading}>
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col gap-1">
          <dt className="text-xs text-[#ffffffaa]">{stat.label}</dt>
          <dd className="order-first text-2xl font-bold tabular-nums">
            {stat.value === undefined ? (
              <span className="inline-block h-8 w-12 animate-pulse rounded bg-white/15" />
            ) : (
              numberFormat.format(stat.value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function BrandPanel() {
  return (
    <div className="hidden flex-col justify-between bg-linear-to-b from-[#1d4ed8] to-[#1e3a8a] p-12 text-white md:flex md:w-[45%] lg:w-[40%]">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-full bg-white p-1.5 shadow-lg">
          <img src={logoUrl} alt="" className="size-full object-contain" />
        </span>
        <span className="text-2xl font-semibold tracking-tight">Food Share</span>
      </div>

      <div className="flex flex-col gap-6">
        <h1 className="text-4xl font-bold tracking-tight">
          Conectando quem doa
          <br />
          com quem precisa
        </h1>
        <p className="max-w-md text-base text-white/80">
          Uma plataforma que une estabelecimentos com excedentes de alimentos a entidades
          beneficiárias que mais precisam. Juntos, reduzimos o desperdício e alimentamos
          comunidades.
        </p>
        <PlatformStats />
      </div>

      <p className="text-xs text-[#ffffff66]">© 2026 Food Share. Todos os direitos reservados.</p>
    </div>
  );
}
