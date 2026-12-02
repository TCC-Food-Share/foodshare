## 1. Backend: banco e datas

- [x] 1.1 `schema.prisma`: `@@index([statusId, orderDate])` em `Order`; `prisma migrate dev --name order_status_order_date_index` gera migration só com o índice (design D4)
- [x] 1.2 `foods/food-dates.ts`: exportar a constante do fuso de Brasília; helper que devolve a data de hoje em Brasília à meia-noite UTC (comparável com `expirationDate`, DT26) e helper que subtrai dias de uma data `yyyy-mm-dd` sem depender do fuso do servidor; specs dos helpers, incluindo 22:30 de Brasília (dia seguinte em UTC) (design D2)

## 2. Backend: tarefa de expiração

- [x] 2.1 `jobs/jobs.constants.ts`: `ORDER_EXPIRATION_JOB = 'order-expiration'`, `ORDER_EXPIRATION_DAYS = 7`, `DAILY_JOBS_CRON = '0 8 * * *'` e o nome `daily-jobs` (design D1)
- [x] 2.2 `jobs/order-expiration.service.ts`: `run(now)` com as datas de corte do design D2 e o laço do design D3 (candidatos por alimento em ordem crescente; por alimento, transação com `lockFood`, releitura do vencimento, `updateMany` condicional a `Pendente` com o motivo de sistema e `cancelledBy = SYSTEM`; falha de um alimento em log, sem parar); motivos buscados por `SYSTEM_CANCELLATION_REASON` com `isSystem: true`; status por `ORDER_STATUS`; retorna `{ affected }` (RF72, RN11, DT65, DT66)
- [x] 2.3 Log de início e fim com as contagens por motivo e de alimentos com falha, sempre, mesmo com zero (design D5)
- [x] 2.4 Registro `order-expiration` no `JobsService` no `onModuleInit`, sem `@Cron` próprio
- [x] 2.5 `jobs/daily-jobs.service.ts`: `@Cron(DAILY_JOBS_CRON, { name: 'daily-jobs', timeZone: 'America/Sao_Paulo' })` que roda as etapas diárias em sequência, cada uma em `try/catch` com log, hoje só a expiração; não registrado no `JobsService` (design D1)
- [x] 2.6 `JobsModule`: providers `OrderExpirationService` e `DailyJobsService`
- [x] 2.7 `admin-jobs.controller.ts`: atualizar a descrição do Scalar citando as tarefas `unverified-accounts-cleanup` e `order-expiration`; sem mudança de comportamento

## 3. Backend: testes

- [x] 3.1 Spec do `OrderExpirationService`, regras: pendente de 7 dias de calendário → "Pedido expirado sem resposta"; de 6 dias → intacto; pedido às 15:00 do dia 01 com a tarefa às 08:00 do dia 08 → cancelado; 00:05 do dia 01 com a tarefa às 08:00 do dia 07 → intacto; 22:30 do dia 01 em Brasília (dia 02 UTC) com a tarefa no dia 08 → cancelado; pendente total com `quantityUpdatedAt` recente e `orderDate` de 7 dias → cancelado (DT65)
- [x] 3.2 Spec, alimento vencido: vencimento ontem → "Alimento vencido"; vencimento hoje → intacto; vencido e pedido de 9 dias → "Alimento vencido" (DT66); três pendentes de 1, 4 e 8 dias do mesmo alimento vencido → os três com "Alimento vencido"
- [x] 3.3 Spec, o que não muda: pedidos `Em andamento`, `Rejeitado`, `Doado` e `Cancelado` antigos de alimento vencido intactos, com motivo e autor anteriores; estoque e status do alimento intactos; pendente recente e em andamento do mesmo alimento intactos; nenhuma gravação em `audit_log`
- [x] 3.4 Spec, idempotência e falhas: segunda execução no mesmo dia → `{ affected: 0 }` e nenhum `updateMany` com efeito; transação do primeiro alimento falhando → segundo alimento cancelado e erro no log; `affected` soma os dois motivos; registro no `JobsService` respondendo por `order-expiration`
- [x] 3.5 Spec do `DailyJobsService`: roda a expiração; erro numa etapa é registrado e não propaga
- [x] 3.6 Teste no banco de teste: aceite e tarefa no mesmo pendente de 7 dias ao mesmo tempo → ou `Em andamento` com estoque descontado uma vez, ou `Cancelado` com estoque intacto e aceite `409`; cancelamento pela entidade e tarefa ao mesmo tempo → um único cancelamento, motivo e autor de quem travou primeiro; exclusão lógica do estabelecimento e tarefa ao mesmo tempo → sem deadlock nem `500`, pendentes em `Rejeitado` ou `Cancelado`, nunca sobrescritos; entidade com 10 pedidos em aberto pode pedir de novo depois da tarefa
- [x] 3.7 Spec da rota: `POST /admin/jobs/order-expiration/run` → `200` com `{ name: 'order-expiration', affected }` e auditoria `job.run`; instituição → `403 ROLE_NOT_ALLOWED`; nome inexistente → `404 JOB_NOT_FOUND`
- [x] 3.8 `npm run lint`, `npx tsc --noEmit` e `npm test` no backend sem erro

## 4. Frontend

- [x] 4.1 Nenhuma mudança de código prevista: conferir que `features/orders/order-status.ts` (`SYSTEM` → "Automático" e "Este pedido foi cancelado automaticamente.") e `features/admin/orders/admin-orders-api.ts` (`SYSTEM` → "Sistema") cobrem o spec "Exibição do cancelamento automático"; se algo faltar, corrigir aqui e rodar `npm run lint` e `npx tsc -b`

## 5. Documentação

- [x] 5.1 `docs/REQUISITOS.md`: acrescentar a DT65 (7 dias de calendário no fuso de Brasília a partir de `orderDate`; pedido de qualquer horário do dia 01 expira na tarefa do dia 08; a alteração de quantidade da RN20 não reinicia a contagem) e a DT66 (pendente com 7 dias ou mais de alimento vencido sai com "Alimento vencido"); citar as duas na observação do RF72
- [x] 5.2 `docs/MODELO-DE-DADOS.md`: registrar que o índice `(statusId, orderDate)` foi aplicado na 6.1
- [x] 5.3 `docs/INFRAESTRUTURA.md`: nome `order-expiration` na etapa 1 da tarefa diária, e que a tarefa diária é uma entrada única (`daily-jobs`) que roda as etapas em ordem, cada uma disparável pelo nome na rota manual
- [x] 5.4 `docs/PENDENCIAS.md`: registrar a diferença entre o "hoje" do feed (`startOfTodayUtc()`, dia UTC) e o dia de Brasília entre 21:00 e 23:59, para decidir na 7.1/7.2 (design, Riscos)
- [x] 5.5 Conferir que o `.env.example` não precisa de variável nova (nenhuma prevista)

## 6. Verificação ponta a ponta e fechamento

- [x] 6.1 Pela API (Scalar ou curl) no dev: criar pendentes, recuar `orderDate` de um para 7 dias atrás e de outro para 6 dias atrás e pôr a validade de um terceiro alimento em ontem, direto no banco; `POST /admin/jobs/order-expiration/run` → o de 7 dias com "Pedido expirado sem resposta", o do alimento vencido com "Alimento vencido", o de 6 dias intacto, todos com `cancelledBy = SYSTEM` e estoque intacto; rodar de novo → `affected: 0`; `audit_log` com `job.run`; log com início, fim e contagens
- [x] 6.2 Conferir o agendamento: com o cron temporariamente num minuto próximo (sem commitar), a tarefa diária roda sozinha e registra o log; voltar para `0 8 * * *` (feito sem mexer no código: num contexto Nest separado, `SchedulerRegistry` mostrou `daily-jobs` com `0 8 * * *` em `America/Sao_Paulo` e próxima execução às 08:00; o job reagendado para cada segundo rodou a expiração com log)
- [x] 6.3 No navegador (dev): entidade e estabelecimento veem o pedido na aba "Cancelado" com o motivo e "Automático"/"Este pedido foi cancelado automaticamente."; a entidade que estava no limite de 10 consegue pedir de novo; no painel, o detalhe do pedido mostra o autor "Sistema"; tela a 400 px sem rolagem horizontal, tema claro e escuro, sem erro no console além do `401` esperado do `/me` (tema escuro não conferido: nenhuma tela mudou nesta change)
- [x] 6.4 Marcar ✅ o item 6.1 em `docs/PLANO-IMPLEMENTACAO.md`
