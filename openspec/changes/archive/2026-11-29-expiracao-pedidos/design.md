## Context

Motivação e escopo em `proposal.md`; comportamento em `specs/pedidos/expiracao` e `specs/admin/tarefas`. O que existe hoje
e molda a solução:

- `jobs/` (4.1) tem o `JobsService`, um registro nome → handler que devolve `{ affected }`, e a
  `UnverifiedAccountsCleanupService`, que se registra no `onModuleInit` e tem o próprio `@Cron(EVERY_HOUR)`. O
  `ScheduleModule.forRoot()` já está no `AppModule`, e `@nestjs/schedule` 6.x já é dependência.
- `admin/jobs/admin-jobs.controller.ts` expõe `POST /admin/jobs/:name/run`, chama `JobsService.run(name)` e grava a
  auditoria `job.run` com `{ affected }`. Nome desconhecido → `404 JOB_NOT_FOUND`.
- `foods/food-order-effects.ts` tem `lockFood(tx, foodId)` (`SELECT … FOR UPDATE`) e `orderStatusId(tx, name)`. Aceite,
  recebimento e cancelamento pelas partes travam o alimento antes de tocar no pedido; a rejeição usa `updateMany`
  condicional ao status `Pendente` (compare-and-swap) sem travar o alimento.
- `account-deletion/account-deletion.service.ts` já grava um motivo de sistema: busca o `CancellationReason` por
  `{ name: SYSTEM_CANCELLATION_REASON.ACCOUNT_CLOSED, isSystem: true }` com `findUniqueOrThrow`.
- `foods/food-dates.ts` tem `dateInBrasilia(instant)` (`yyyy-mm-dd` em Brasília) e `brasiliaMidnight(date)` (meia-noite de
  Brasília em UTC, sem horário de verão desde 2019). A data de vencimento é gravada à meia-noite UTC do dia escolhido
  (DT26), e o feed considera vencido o que é anterior a `startOfTodayUtc()`.
- `Order` tem `orderDate`, `statusId`, `cancellationReasonId` e `cancelledBy`, e os índices `(foodId, statusId)` e
  `(beneficiaryEntityId, statusId)`. O índice `(statusId, orderDate)` está previsto em `docs/MODELO-DE-DADOS.md` e ainda
  não existe.
- Frontend: `features/orders/order-status.ts` já tem `SYSTEM` → "Automático" e "Este pedido foi cancelado
  automaticamente."; `features/admin/orders/admin-orders-api.ts` já tem `SYSTEM` → "Sistema".

## Goals / Non-Goals

**Goals:**

- Cancelar os pendentes do RF72 com o motivo certo, a contagem da DT65 e a prioridade da DT66.
- Mesmas garantias de concorrência das ações das partes: uma transação por alimento, alimento travado antes dos pedidos,
  transição condicional ao status `Pendente`.
- Idempotência por construção: o filtro só pega pedidos ainda `Pendente`.
- Deixar pronta a tarefa diária das 08:00 para a 6.2 só acrescentar etapas, na ordem de `docs/INFRAESTRUTURA.md`.

**Non-Goals:**

- Lembretes (RF73, RF74) e `OrderReminder`: 6.2.
- Trava entre várias instâncias do backend (advisory lock): `docs/INFRAESTRUTURA.md` assume uma instância.
- Corrigir o `startOfTodayUtc()` do feed (Riscos).
- Tela no painel para disparar tarefas.

## Decisions

### 1. Duas peças em `jobs/`: a etapa e o cron diário

- **`OrderExpirationService`**: a regra da expiração. Método `run(now = new Date()): Promise<JobResult>`, registrado no
  `JobsService` como `order-expiration` no `onModuleInit`. Não tem `@Cron` próprio.
- **`DailyJobsService`**: um único `@Cron('0 8 * * *', { name: 'daily-jobs', timeZone: 'America/Sao_Paulo' })` que roda
  as etapas diárias **em sequência**, cada uma num `try/catch` próprio: a falha de uma é registrada em log e não impede a
  seguinte. Nesta change a lista tem só a expiração; a 6.2 acrescenta o lembrete do estabelecimento e os da entidade
  depois dela. O `daily-jobs` não é registrado no `JobsService`: o administrador dispara cada etapa pelo nome.

Constantes em `jobs.constants.ts`: `ORDER_EXPIRATION_JOB = 'order-expiration'`, `DAILY_JOBS_CRON = '0 8 * * *'`,
`ORDER_EXPIRATION_DAYS = 7` e o fuso `America/Sao_Paulo` (reaproveitar a constante de `food-dates.ts`, exportando-a, em
vez de repetir a string).

Alternativa: um `@Cron` às 08:00 em cada service (como a limpeza de contas). O `@nestjs/schedule` não garante ordem
entre crons do mesmo horário, e `docs/INFRAESTRUTURA.md` exige a expiração **antes** dos lembretes, para o lembrete do 5º
dia nunca ir para um pedido que a mesma execução cancelaria. Com uma única entrada, a ordem é a do código.

### 2. Datas de corte

```
today        = dateInBrasilia(now)                         // 'yyyy-mm-dd' em Brasília
expiredBefore = new Date(`${today}T00:00:00.000Z`)          // vencimento < hoje (DT26: gravado à meia-noite UTC)
orderCutoff   = brasiliaMidnight(today − 6 dias)            // orderDate < corte ⇔ dia do pedido (Brasília) ≤ hoje − 7
```

- **DT65:** pedido do dia `D` expira quando `hoje − D ≥ 7`, ou seja, `D ≤ hoje − 7`, ou seja, `orderDate` antes da
  meia-noite de Brasília de `hoje − 6`. Exemplo: hoje = 08; corte = 02 00:00 BRT (02 03:00 UTC). O pedido de 01 às 22:30
  BRT (02 01:30 UTC) é anterior ao corte e expira; o de 02 às 00:05 BRT, não.
- A subtração de dias é feita sobre a data `yyyy-mm-dd` (`Date.UTC` + `setUTCDate`), sem passar por horário local do
  servidor.
- **Vencido:** compara com a data de hoje **em Brasília**, não com o dia UTC. Às 08:00 os dois coincidem; numa execução
  manual entre 21:00 e 23:59 de Brasília, o dia UTC já é o seguinte, e `startOfTodayUtc()` trataria como vencido um
  alimento que vence hoje. O helper novo (`startOfTodayInBrasiliaAsUtcDate` ou nome equivalente) fica em `food-dates.ts`.
- `run(now)` recebe o instante para os testes fixarem o relógio, como na `UnverifiedAccountsCleanupService`.

### 3. Uma transação por alimento

```
pendingId, cancelledId = orderStatusId(...)
foodExpiredReasonId, orderExpiredReasonId = cancellationReason.findUniqueOrThrow({ name, isSystem: true })

foodIds = order.findMany({
  where: { statusId: pendingId, OR: [{ food: { expirationDate: { lt: expiredBefore } } },
                                     { orderDate: { lt: orderCutoff } }] },
  distinct: ['foodId'], select: { foodId }, orderBy: { foodId: 'asc' } })

para cada foodId (em ordem crescente):
  try $transaction:
    lockFood(foodId)
    food = food.findUniqueOrThrow({ id: foodId, select: { expirationDate } })   // relido depois da trava
    se food.expirationDate < expiredBefore:
      foodExpired += order.updateMany({ where: { foodId, statusId: pendingId },
                                        data: { statusId: cancelledId, cancellationReasonId: foodExpiredReasonId,
                                                cancelledBy: SYSTEM } }).count
    senão:
      orderExpired += order.updateMany({ where: { foodId, statusId: pendingId, orderDate: { lt: orderCutoff } },
                                         data: { …, cancellationReasonId: orderExpiredReasonId, … } }).count
  catch: logger.error(foodId, stack) e segue

log: início, fim, foodExpired, orderExpired, falhas
return { affected: foodExpired + orderExpired }
```

- **DT66 sem caso especial:** se o alimento está vencido, **todos** os pendentes dele saem com "Alimento vencido",
  inclusive os de 7 dias ou mais. Só alimento não vencido usa o corte de data.
- **Trava do alimento:** a mesma primeira trava do aceite, do recebimento e do cancelamento pelas partes, então essas
  operações serializam com a tarefa. A rejeição não trava o alimento, mas os dois lados usam `updateMany` condicional a
  `statusId = Pendente`: o que chegar depois afeta 0 linhas (a rejeição responde o `409 ORDER_NOT_PENDING` que já
  existe).
- **Sem ciclo de travas:** a tarefa trava um único alimento por transação e depois só pedidos desse alimento. As
  exclusões de instituição travam instituição → alimentos (id crescente) → pedidos; a tarefa nunca trava instituição,
  então não fecha ciclo com elas. Se a exclusão do estabelecimento vence, os pendentes já estão `Rejeitado` e o
  `updateMany` não os pega.
- **Uma transação por alimento, e não uma só para tudo:** uma falha isolada não desfaz o resto (spec "Falha em um
  alimento"), e a tarefa não segura dezenas de travas de alimento de uma vez enquanto as partes tentam aceitar.
- **`deleted` do pedido não entra no filtro:** um pendente com `deleted = true` não deveria existir (a RN29 cancela os
  pendentes da entidade excluída), e, se existir, cancelá-lo é o certo.
- **`updatedAt`** muda pelo `@updatedAt`. Não há `cancelledAt` no modelo, e o RF72 não pede.
- **Sem estoque:** nenhuma chamada a `returnReservedQuantity` nem a `applyNewQuantityToPendingOrders`: cancelar
  `Pendente` não mexe no estoque (DT32).

Alternativa: um único `UPDATE … WHERE statusId = Pendente AND (…)` para tudo. Mais simples, mas trava as linhas de pedido
sem travar o alimento antes, em ordem arbitrária. Um aceite que trava o alimento e depois atualiza vários pendentes do
mesmo alimento (DT31) pode travar as mesmas linhas na ordem inversa e gerar deadlock, que o Postgres resolve abortando um
dos dois. Por alimento, a ordem é a das convenções.

### 4. Índice `(statusId, orderDate)`

Migration `order_status_order_date_index` só com `@@index([statusId, orderDate])` em `Order`, como prevê
`docs/MODELO-DE-DADOS.md`. Serve à busca dos candidatos por data e, na 6.2, ao lembrete do 5º dia. O caminho do alimento
vencido usa o índice `(foodId, statusId)` que já existe.

### 5. Log e resultado

- `Logger(OrderExpirationService.name)`: `Order expiration started.` no início; no fim,
  `Order expiration finished: N cancelled (food expired: A, no response: B, failed foods: F).` Sempre, mesmo com zero
  (a convenção pede início, fim e contagem; a limpeza de contas só loga quando apaga algo, e não muda aqui).
- `JobResult` continua `{ affected }`: a rota manual e a auditoria `job.run` já usam esse formato. O detalhe por motivo
  fica no log.
- A execução agendada não grava auditoria (RN46 vale para escrita de administrador). A manual já grava `job.run` pelo
  controller.

### 6. Frontend sem mudança

Os rótulos de `SYSTEM` e a exibição de motivo e autor no detalhe, nos cards e na tabela de pedidos já existem desde a 3.2,
a 4.4 e a 5.5. A verificação confere as três telas com um pedido cancelado pela tarefa.

## Risks / Trade-offs

- [Execução manual perto da meia-noite] → as datas de corte usam o dia de Brasília, então rodar às 23:00 dá o mesmo
  resultado que às 08:00 do mesmo dia, exceto pelos pedidos feitos entre as duas.
- [O feed usa `startOfTodayUtc()`] → entre 21:00 e 23:59 de Brasília, o feed esconde e recusa pedido para um alimento que
  vence no dia, enquanto a tarefa o trata como válido. É comportamento anterior, fora do RF72; a tarefa segue a RN19 pelo
  dia de Brasília. Registrar em `docs/PENDENCIAS.md` para decidir na 7.1/7.2, sem mexer no feed aqui.
- [Servidor parado às 08:00] → a execução do dia não acontece; a do dia seguinte cancela tudo que ficou para trás, porque
  o filtro é "7 dias ou mais", não "exatamente 7". A rota manual cobre o caso de urgência.
- [Duas instâncias do backend] → as duas rodariam a tarefa; as travas de alimento e o `updateMany` condicional impedem
  cancelamento duplo ou sobrescrita de motivo, mas os logs contariam em dobro. `docs/INFRAESTRUTURA.md` já registra a
  premissa de instância única.
- [Muitos alimentos com pendentes] → uma transação por alimento é mais lenta que um `UPDATE` único, mas o volume do TCC é
  pequeno, e a tarefa roda uma vez por dia.

## Migration Plan

1. `prisma migrate dev --name order_status_order_date_index` no ambiente local; a migration só cria o índice.
2. No deploy, o Coolify aplica a migration; não há backfill nem variável nova.
3. Rollback: reverter o código basta. O índice pode ficar (a 6.2 também usa).
4. Depois do deploy no staging, a primeira execução das 08:00 cancela de uma vez todos os pendentes antigos e de alimento
   vencido que se acumularam desde o MVP. É o comportamento esperado; vale avisar a dupla antes, ou rodar pela rota
   manual e conferir o número.

## Open Questions

Nenhuma. A contagem (DT65) e a prioridade dos motivos (DT66) foram decididas com a dupla antes da proposta.
