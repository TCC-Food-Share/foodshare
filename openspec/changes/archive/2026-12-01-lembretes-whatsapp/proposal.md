## Why

Um pedido `Em andamento` que a entidade esquece de confirmar deixa o alimento `Reservado` e ocupa uma das 10 vagas dela
(DT07), e um pedido `Pendente` que o estabelecimento não vê expira em 7 dias (RF72) sem ninguém ter respondido. O RF73 e o
RF74 pedem lembretes por WhatsApp nesses dois casos. É o item 6.2 do plano, que depende da 6.1 (`expiracao-pedidos`), já
em `develop`: a tarefa diária das 08:00 (`daily-jobs`) existe e hoje só roda a expiração.

## What Changes

Cobre o **RF73**, o **RF74**, o **RNF17** e as regras **RN42, RN43 e RN44**, com as decisões novas **DT67 a DT70**
(abaixo). Usa a DT35 (só celular de 11 dígitos tem WhatsApp), a DT65 (dias de calendário em Brasília), a RN36 (nome
público) e a pendência P01 (lembretes desligados até existir o número dedicado), que já valem.

### Backend

- **Model `OrderReminder` e enum `OrderReminderKind`** (`ENTITY_DAY_3`, `ENTITY_DAY_7`, `ESTABLISHMENT_DAY_5`), como em
  `docs/MODELO-DE-DADOS.md`: um registro por lembrete enviado, único por pedido e tipo (RN42).
- **Cliente do webhook do n8n (RNF17, RN43):** `POST N8N_WEBHOOK_URL` com o header `X-Webhook-Secret`, timeout de 5 s e
  nenhuma nova tentativa na mesma execução. Falha gera log de erro e não afeta nada mais. Com `N8N_WEBHOOK_URL` vazio, as
  tarefas só registram em log que os lembretes estão desligados.
- **Lembrete do estabelecimento (RF74):** pedido `Pendente` no 5º dia, avisando que expira em 2 dias.
- **Lembretes da entidade (RF73):** pedido `Em andamento` no 3º e no 7º dia do aceite, pedindo a confirmação de
  recebimento.
- **Destino:** o celular institucional do destinatário em formato internacional (`55` + DDD + número, RN42); número de 10
  dígitos (fixo) é pulado (DT68).
- **Payload:** o de `docs/INFRAESTRUTURA.md`, com o nome público do destinatário em `institutionName` e o campo novo
  `counterpartName` com o da outra instituição (DT70). O texto da mensagem fica no n8n.
- **Agendamento:** as duas tarefas entram na `daily-jobs` das 08:00 depois da expiração, na ordem de
  `docs/INFRAESTRUTURA.md` (expiração → estabelecimento → entidade), e ficam disparáveis pela rota de administrador
  `POST /admin/jobs/:name/run`, com auditoria `job.run`.
- **Variáveis novas no `.env.example`:** `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` e `FRONTEND_URL` (já listadas em
  `docs/INFRAESTRUTURA.md`, ainda ausentes do código).

### Frontend

- **Aviso da RN44** junto ao celular institucional: "Este número receberá lembretes de pedidos por WhatsApp." na etapa
  institucional do cadastro e na edição do próprio perfil, para estabelecimento e entidade (DT69).

### Documentação

- `docs/REQUISITOS.md`: DT67 a DT70, citadas no RF73, no RF74 e na RN44.
- `docs/MODELO-DE-DADOS.md`: registrar que `OrderReminder` foi aplicado na 6.2.
- `docs/INFRAESTRUTURA.md`: payload com `counterpartName`, nomes das tarefas novas, janela de recuperação e a conversão
  do telefone (a função do backend serve só o webhook; o link `wa.me` continua no frontend, com a mesma regra).
- `docs/PLANO-IMPLEMENTACAO.md`: item 6.2 marcado ✅ ao fim.

**Decisões tomadas com a dupla antes da proposta:**

- **DT67:** os dias dos lembretes contam como a DT65: dias de calendário no fuso de Brasília, a partir de `orderDate`
  (estabelecimento) ou `acceptedAt` (entidade). Cada lembrete vale do seu dia até a véspera do marco seguinte, para
  recuperar um dia perdido (servidor parado, n8n fora) sem disparar lembrete velho: entidade 3º dia do 3º ao 6º, 7º dia
  do 7º ao 13º; estabelecimento do 5º ao 6º (no 7º a expiração cancela o pedido). Fora da janela, o lembrete não sai mais.
  Ao ligar o webhook depois de semanas desligado, pedidos antigos não recebem nada.
- **DT68:** celular institucional com 10 dígitos (fixo, sem WhatsApp, DT35) é pulado: o webhook não é chamado, nada é
  gravado em `order_reminder` e o log registra o pulo.
- **DT69:** o aviso da RN44 aparece no cadastro público e na edição do próprio perfil. As telas do painel (RF41, RF44) não
  mostram o aviso.
- **DT70:** o payload leva o nome público (RN36) do destinatário em `institutionName` e o da outra instituição do pedido no
  campo novo `counterpartName`, para a mensagem citar de quem é a doação ("confirme o recebimento do Arroz da Padaria X").

**Detalhes sem RF, RN ou DT, seguindo regras que já valem (registrados no design, sem DT nova):**

1. "Ainda não confirmado" e "ainda sem resposta" são relidos logo antes de cada envio: se o pedido mudou de status depois
   da busca, o lembrete não sai.
2. `N8N_WEBHOOK_URL` preenchido com `N8N_WEBHOOK_SECRET` ou `FRONTEND_URL` vazio é configuração incompleta: os lembretes
   ficam desligados, com log de erro, em vez de chamar o webhook sem segredo ou com link quebrado.
3. A quantidade vai no payload como texto no formato brasileiro (`"2,5"`), sem zeros à direita, e a unidade pela sigla
   (`"kg"`), porque o payload só existe para montar a mensagem.

### Fora desta change

- Comprar o chip, conectar o número no n8n e criar o fluxo de produção (P01, `docs/PENDENCIAS.md`). A change testa com um
  fluxo do n8n que só registra o payload; staging e produção ficam com `N8N_WEBHOOK_URL` vazio.
- Lembretes por e-mail ou dentro do app: e-mail está fora do escopo (RN45), e nenhum RF pede notificação na tela.
- Aviso às instituições sobre o cancelamento pela expiração (6.1): o RF72 não pede.
- Tela no painel para disparar tarefas ou ver lembretes enviados: só a rota de administrador.
- Trava para várias instâncias do backend (advisory lock): `docs/INFRAESTRUTURA.md` assume uma instância.
- Revisão visual das telas de cadastro e perfil: 7.1.

## Capabilities

### New Capabilities

- `pedidos/lembretes`: lembretes por WhatsApp via webhook do n8n ao estabelecimento (5º dia de pedido `Pendente`) e à
  entidade (3º e 7º dia de pedido `Em andamento`), com envio único por pedido e tipo, janela de recuperação, pulo de número
  fixo, payload, desligamento pela variável vazia, isolamento de falhas e execução manual (RF73, RF74, RNF17, RN42, RN43,
  DT67, DT68, DT70).

### Modified Capabilities

- `admin/tarefas`: as tarefas cadastradas passam a incluir `establishment-reminders` e `entity-reminders`, com cenários de
  execução manual.
- `estabelecimentos/cadastro` e `entidades-beneficiarias/cadastro`: requisito novo do aviso da RN44 na etapa institucional
  (DT69).
- `estabelecimentos/edicao-cadastro` e `entidades-beneficiarias/edicao-cadastro`: requisito novo do aviso da RN44 na
  edição do perfil (DT69).

## Impact

- **Backend:** módulo novo `whatsapp/` com o cliente do webhook (`N8nWebhookClient`, `fetch` nativo do Node 22 com
  `AbortSignal.timeout`) e a conversão do celular para o formato internacional. Em `jobs/`, `OrderRemindersService` com as
  duas tarefas, registradas no `JobsService`, e `DailyJobsService` com as duas etapas novas depois da expiração. Reusa
  `dateInBrasilia`, `brasiliaMidnight` e `daysBefore` (`foods/food-dates.ts`), `orderStatusId` e `ORDER_STATUS`. Sem código
  de erro novo na API, sem dependência nova.
- **Banco:** migration `order_reminder` com o enum e a tabela (FK com `onDelete: Cascade`, então as exclusões permanentes
  de pedido, alimento e instituição continuam funcionando).
- **Frontend:** uma linha de aviso em `features/auth/sign-up/institutional-step.tsx` e em
  `features/profile/profile-form.tsx`.
- **Variáveis:** `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `FRONTEND_URL` no `backend/.env.example`. No Coolify, staging e
  produção seguem com `N8N_WEBHOOK_URL` vazio até a P01.
