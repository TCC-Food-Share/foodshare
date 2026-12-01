## 1. Backend: banco e configuração

- [x] 1.1 `schema.prisma`: enum `OrderReminderKind` (`ENTITY_DAY_3`, `ENTITY_DAY_7`, `ESTABLISHMENT_DAY_5`), model `OrderReminder` (`order_reminder`, FK `Order` com `onDelete: Cascade`, `sentAt @default(now())`, `@@unique([orderId, kind])`) e `Order.reminders`; `prisma migrate dev --name order_reminder` (design D1)
- [x] 1.2 `backend/.env.example`: `FRONTEND_URL`, `N8N_WEBHOOK_URL` (vazio) e `N8N_WEBHOOK_SECRET` (vazio), com comentário curto em pt-BR, como as demais variáveis (design D8)

## 2. Backend: módulo `whatsapp/`

- [x] 2.1 `whatsapp/whatsapp-phone.ts`: `toWhatsappNumber(phone)` (só dígitos; 11 → `'55' + dígitos`; senão `null`), com comentário curto de que a regra espelha `frontend/src/lib/whatsapp.ts`; e o mesmo comentário no `whatsappUrl` do frontend (DT35, DT68, design D2)
- [x] 2.2 `whatsapp/public-institution-name.ts`: `publicInstitutionName({ tradeName, companyName })` → `tradeName ?? companyName` (RN36)
- [x] 2.3 `whatsapp/n8n-webhook.client.ts`: `N8nWebhookClient` com `config()` (lê `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` e `FRONTEND_URL` a cada chamada, com `trim` e sem barra final; estados `disabled`, `misconfigured` com as variáveis faltando, `enabled`) e `send(url, secret, payload)` (`POST` JSON com `X-Webhook-Secret`, `AbortSignal.timeout(5000)`, `true` só em `2xx`, nunca lança, log de erro com `kind`, `orderId` e status ou mensagem, sem `phone` nem segredo); `fetch` injetável com padrão `globalThis.fetch` (RNF17, RN43, design D2)
- [x] 2.4 `whatsapp/whatsapp.module.ts` exportando o `N8nWebhookClient`; tipo `ReminderPayload` com `counterpartName` (DT70, design D5)
- [x] 2.5 Specs: `toWhatsappNumber` com `"(18) 99999-9999"` → `"5518999999999"`, 10 dígitos → `null`, vazio → `null`; `publicInstitutionName` com e sem nome fantasia; `config()` nos três estados, incluindo URL preenchida com segredo ou `FRONTEND_URL` vazio; `send` com `fetch` falso: corpo e headers certos, `200` → `true`, `500` → `false` com log sem `phone`, timeout e erro de rede → `false` sem lançar

## 3. Backend: tarefas de lembrete

- [x] 3.1 `jobs/jobs.constants.ts`: `ESTABLISHMENT_REMINDERS_JOB = 'establishment-reminders'`, `ENTITY_REMINDERS_JOB = 'entity-reminders'` e `REMINDER_WINDOWS` (`ESTABLISHMENT_DAY_5` 5–6, `ENTITY_DAY_3` 3–6, `ENTITY_DAY_7` 7–13) (DT67, design D3)
- [x] 3.2 `jobs/order-reminders.service.ts`: `runEstablishmentReminders(now)` e `runEntityReminders(now)` sobre o laço do design D4: configuração desligada ou incompleta → log e `{ affected: 0 }` sem consultar; candidatos por status, janela (`orderDate` ou `acceptedAt` entre `brasiliaMidnight(daysBefore(today, b))` e `brasiliaMidnight(daysBefore(today, a − 1))`), `reminders: { none: { kind } }`, pedido e instituições não excluídos, em ordem de id; número fixo pulado com log; releitura do status antes do envio; envio; gravação com `createMany({ skipDuplicates: true })` só depois de sucesso; contagens `sent`, `skipped`, `failed`; status por `ORDER_STATUS` (RF73, RF74, RN42, DT67, DT68)
- [x] 3.3 Payload do design D5: destinatário e outra parte pelo tipo, `quantity` em pt-BR sem zeros à direita e sem separador de milhar, `unit` pela sigla, `orderUrl` = `FRONTEND_URL` + `/pedidos/:id` (DT70)
- [x] 3.4 Uma execução de lembretes por vez no processo: a segunda chamada espera a primeira terminar (design D4)
- [x] 3.5 Log de início e fim de cada tarefa com enviados, pulados e falhas, sempre, mesmo com zero
- [x] 3.6 Registro de `establishment-reminders` e `entity-reminders` no `JobsService` no `onModuleInit`, sem `@Cron` próprio
- [x] 3.7 `jobs/daily-jobs.service.ts`: etapas `order-expiration` → `establishment-reminders` → `entity-reminders`; `JobsModule` importa `WhatsappModule` e declara `OrderRemindersService` (design D6)
- [x] 3.8 `admin-jobs.controller.ts`: descrição do Scalar com as quatro tarefas; sem mudança de comportamento

## 4. Backend: testes

- [x] 4.1 Spec do `OrderRemindersService`, janelas do estabelecimento (com relógio fixo e cliente falso): pendente feito às 15:00 do dia 01 com a tarefa às 08:00 do dia 06 → enviado e gravado; 00:05 do dia 01 com a tarefa no dia 05 → nada; 22:30 do dia 01 em Brasília (dia 02 UTC) com a tarefa no dia 06 → enviado; tarefa no dia 07 sem envio anterior → enviado; tarefa no dia 08 → nada; pedido `Em andamento`, `Rejeitado` ou `Cancelado` no 5º dia → nada; pendente total com `quantityUpdatedAt` no 3º dia → enviado no 5º
- [x] 4.2 Spec, janelas da entidade: aceito às 18:00 do dia 01 com a tarefa às 08:00 do dia 04 → `ENTITY_DAY_3`; dia 08 com `ENTITY_DAY_3` gravado → `ENTITY_DAY_7`; dia 03 → nada; dia 06 sem envio → `ENTITY_DAY_3`; dia 08 sem nenhum envio → só `ENTITY_DAY_7`; dia 15 → nada; pedido `Doado` ou `Cancelado` → nada
- [x] 4.3 Spec, envio único e falhas: segunda execução no mesmo dia → nenhum envio, `{ affected: 0 }`; cliente devolvendo `false` → nada gravado e a execução seguinte na janela envia; três envios com falha no segundo → primeiro e terceiro gravados, `affected: 2`, log do segundo com id e tipo; status mudado entre a busca e o envio → não envia nem grava; gravação falhando depois do envio → log, conta como falha, segue; duas execuções simultâneas → cada lembrete enviado uma vez
- [x] 4.4 Spec, configuração e destino: `N8N_WEBHOOK_URL` vazio → nenhuma consulta nem envio, log de desligado, `{ affected: 0 }`; segredo vazio → log de erro, nada enviado; celular institucional de 10 dígitos → pulado, nada gravado, log; payload completo do cenário "Payload do lembrete da entidade" (2,5 kg de Arroz, `counterpartName` do estabelecimento); estabelecimento sem nome fantasia → razão social em `institutionName`; quantidade 10,00 → `"10"`; pedido e alimento intactos depois do envio
- [x] 4.5 Spec do `DailyJobsService`: as três etapas rodam na ordem expiração → estabelecimento → entidade; falha da expiração é registrada e as duas etapas de lembrete rodam
- [x] 4.6 Teste no banco de teste (feito no banco de dev com fixtures removidas no fim; o repositório não tem suíte de integração): migration aplicada; `@@unique([orderId, kind])` recusa duplicado e `skipDuplicates` não lança; exclusão permanente de pedido (RF54), de alimento (RF51) e de instituição (RF45, RF46) com lembrete gravado → sem erro de FK, lembretes apagados; tarefa diária com pendente de alimento vencido no 5º dia → cancelado pela expiração e sem lembrete
- [x] 4.7 Spec da rota: `POST /admin/jobs/establishment-reminders/run` e `/entity-reminders/run` → `200` com `{ name, affected }` e auditoria `job.run`; com a variável vazia → `affected: 0` e auditoria com 0; instituição → `403 ROLE_NOT_ALLOWED`
- [x] 4.8 `npm run lint`, `npx tsc --noEmit` e `npm test` no backend sem erro

## 5. Frontend

- [x] 5.1 `lib/whatsapp.ts`: constante `WHATSAPP_REMINDER_NOTICE` com "Este número receberá lembretes de pedidos por WhatsApp." (RN44)
- [x] 5.2 `features/auth/sign-up/institutional-step.tsx`: o aviso abaixo do campo "Celular institucional" (descrição do campo; acrescentar a prop ao `TextField` se ele ainda não tiver), visível junto da mensagem de erro (DT69)
- [x] 5.3 `features/profile/profile-form.tsx`: `FormDescription` com o aviso no campo "Celular institucional", antes do `FormMessage`; `profile-view.tsx` sem mudança (DT69)
- [x] 5.4 Testes de componente, se a tela já tiver: aviso presente na etapa institucional e no modo edição do perfil; ausente no modo visualização (o frontend não tem suíte de testes; conferido no navegador em 7.4)
- [x] 5.5 `npm run lint`, `npx tsc -b` e os testes do frontend sem erro (sem suíte de testes no frontend)

## 6. Documentação

- [x] 6.1 `docs/REQUISITOS.md`: DT67 (dias de calendário em Brasília a partir de `orderDate` ou `acceptedAt`; janelas 5–6, 3–6 e 7–13; fora delas o lembrete não sai), DT68 (celular de 10 dígitos pulado, sem gravação, com log), DT69 (aviso da RN44 no cadastro público e na edição do próprio perfil, fora do painel) e DT70 (`institutionName` do destinatário e `counterpartName` da outra instituição); citá-las na coluna "O que muda" do RF73 e do RF74 e na RN44
- [x] 6.2 `docs/MODELO-DE-DADOS.md`: registrar que `OrderReminder` e `OrderReminderKind` foram aplicados na 6.2 (`order_reminder`)
- [x] 6.3 `docs/INFRAESTRUTURA.md`: payload com `counterpartName` e `quantity` em pt-BR; nomes `establishment-reminders` e `entity-reminders` nas etapas da tarefa diária e na lista da rota manual; recuperação dentro da janela da DT67 no lugar de "a tarefa do dia seguinte tenta de novo"; `toWhatsappNumber` no backend só para o webhook, com a mesma regra do `wa.me` do frontend; configuração incompleta desliga os lembretes
- [x] 6.4 `docs/PENDENCIAS.md` (P01): ao ligar, preencher também `FRONTEND_URL` e conferir pela rota manual

## 7. Verificação ponta a ponta e fechamento

- [x] 7.1 Fluxo de teste no n8n (ou receptor local equivalente; usado um receptor HTTP local, com as variáveis passadas no ambiente do processo, sem mexer no `.env`) que confere o `X-Webhook-Secret` e só registra o payload; `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` e `FRONTEND_URL` no `.env` local
- [x] 7.2 Pela API no dev: criar um pendente e recuar `orderDate` 5 dias; aceitar dois pedidos e recuar `acceptedAt` 3 e 7 dias; um terceiro aceito com entidade de celular fixo; direto no banco. `POST /admin/jobs/establishment-reminders/run` e `/entity-reminders/run` → o fluxo recebe exatamente `ESTABLISHMENT_DAY_5`, `ENTITY_DAY_3` e `ENTITY_DAY_7` com o payload certo e o link abrindo o pedido; o de celular fixo pulado no log; rodar de novo → nada chega, `affected: 0`; `order_reminder` com três linhas; `audit_log` com `job.run`
- [x] 7.3 Webhook desligado no meio (URL inválida): o envio falha com log sem telefone, nada gravado; religar e rodar → o lembrete chega uma vez. Esvaziar `N8N_WEBHOOK_URL` → log de desligado e `affected: 0`
- [x] 7.4 No navegador (dev): aviso visível na etapa institucional do cadastro (estabelecimento e entidade) e no modo edição do perfil, ausente no modo visualização e no painel; tela a 400 px sem rolagem horizontal, tema claro e escuro, console sem erro além do `401` esperado do `/me`
- [x] 7.5 Marcar ✅ o item 6.2 em `docs/PLANO-IMPLEMENTACAO.md`
