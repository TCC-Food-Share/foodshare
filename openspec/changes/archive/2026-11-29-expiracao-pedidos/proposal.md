## Why

Hoje um pedido `Pendente` que o estabelecimento nunca responde fica aberto para sempre: ocupa uma das 10 vagas da
entidade (DT07) e continua na fila mesmo depois que o alimento venceu (RN19). O RF72 e a RN11 pedem uma tarefa diária
que cancele esses pedidos. É o item 6.1 do plano, que depende da 3.2 (`cancelar-pedido`), já em `develop`. O módulo
`jobs/`, o `ScheduleModule` e a rota `POST /admin/jobs/:name/run` já existem desde a 4.1, ainda sem nenhuma tarefa
diária.

## What Changes

Cobre o **RF72** e a **RN11**, com as decisões novas **DT65 e DT66** (abaixo). Usa a RN19, a RN31, a DT26, a DT32 (cancelar
`Pendente` não mexe no estoque), a DT33 e a DT44 (`cancelledBy = SYSTEM` para a expiração), que já valem.

### Backend (módulo `jobs/`)

- **Tarefa `order-expiration` (RF72, RN11):** cancela os pedidos `Pendente` que se encaixam numa das regras, com
  `cancelledBy = SYSTEM` e o motivo de sistema correspondente:
  - alimento vencido (data de vencimento anterior a hoje, no fuso de Brasília): motivo "Alimento vencido";
  - 7 dias de calendário ou mais desde a data do pedido, contados no fuso de Brasília (DT65): motivo "Pedido expirado
    sem resposta".
  - Se as duas valem, grava "Alimento vencido" (DT66).
- **Sem efeito colateral:** cancelar um `Pendente` não muda o estoque, o status do alimento nem os outros pedidos
  (DT32). A vaga da entidade no limite de 10 é liberada (DT07).
- **Idempotente (RN11):** rodar duas vezes no mesmo dia não muda nada, porque só pedidos ainda `Pendente` são tocados.
- **Concorrência:** cada alimento é processado na sua própria transação, com o alimento travado antes dos pedidos (a
  mesma ordem do aceite e do cancelamento). Aceite, rejeição ou cancelamento pela parte que chega junto ou passa antes, ou
  espera e recebe o `409` que já existe. Uma falha num alimento é registrada em log e não impede os outros.
- **Agendamento:** uma tarefa diária às 08:00 (`America/Sao_Paulo`) que roda, em ordem, as etapas diárias de
  `docs/INFRAESTRUTURA.md`. Nesta change, a única etapa é a expiração; a 6.2 acrescenta os lembretes depois dela.
- **Execução manual:** a tarefa se registra no `JobsService` e passa a responder em
  `POST /admin/jobs/order-expiration/run`, com auditoria `job.run`, como a limpeza de contas da 4.1.
- **Log:** início, fim e quantos pedidos foram cancelados por motivo (convenção de tarefas agendadas).
- **Índice:** `@@index([statusId, orderDate])` em `Order`, já previsto em `docs/MODELO-DE-DADOS.md` para esta tarefa.

### Frontend

- Nenhuma tela nova. O pedido cancelado pela tarefa já aparece na aba "Cancelado" das instituições com o motivo e "Este
  pedido foi cancelado automaticamente." (DT33), e no painel com o autor "Sistema" (DT64). A change só confere isso na
  verificação.

### Documentação

- `docs/REQUISITOS.md`: DT65 e DT66 novas, citadas na observação do RF72.
- `docs/MODELO-DE-DADOS.md`: registrar que o índice `(statusId, orderDate)` foi aplicado na 6.1.
- `docs/INFRAESTRUTURA.md`: nome da tarefa (`order-expiration`) na lista da tarefa diária.
- `docs/PLANO-IMPLEMENTACAO.md`: item 6.1 marcado ✅ ao fim.

**Decisões tomadas com a dupla antes da proposta:**

- **DT65:** os "7 dias ou mais sem resposta" do RF72 são dias de calendário no fuso de Brasília: o pedido feito em
  qualquer horário do dia 01 é cancelado na tarefa do dia 08. Bate com os "dias corridos" de `docs/INFRAESTRUTURA.md` e
  com o RF74 (lembrete no 5º dia, "expira em 2 dias").
- **DT66:** pedido `Pendente` com 7 dias ou mais **e** de alimento vencido é cancelado com o motivo "Alimento vencido",
  a causa mais concreta: mesmo com resposta, o pedido não poderia ser atendido.

**Detalhes sem RF, RN ou DT, seguindo regras que já valem (registrados no design, sem DT nova):**

1. "Alimento vencido" segue a RN19 e a DT26: a data de vencimento é anterior ao dia de hoje no fuso de Brasília. No
   próprio dia do vencimento o alimento ainda vale, e o pedido continua.
2. "Sem resposta" é contado de `orderDate` (`docs/MODELO-DE-DADOS.md`). A alteração de quantidade do pedido total
   (RN20, `quantityUpdatedAt`) não é resposta do estabelecimento e não reinicia a contagem.

### Fora desta change

- Lembretes por WhatsApp (RF73, RF74), `OrderReminder` e o cliente do n8n: 6.2.
- Aviso às instituições sobre o cancelamento automático (e-mail ou WhatsApp): e-mail está fora do escopo, e o RF72 não
  pede aviso.
- Expiração de pedidos `Em andamento`: nenhum RF; os lembretes da 6.2 cuidam deles.
- Tela no painel para disparar tarefas: só a rota de administrador, como prevê `docs/INFRAESTRUTURA.md`.
- Limpeza do `access_log` (`docs/PENDENCIAS.md`): depende de decisão de retenção que ainda não existe.
- Trava para várias instâncias do backend (advisory lock): `docs/INFRAESTRUTURA.md` assume uma instância só.

## Capabilities

### New Capabilities

- `pedidos/expiracao`: cancelamento automático e diário dos pedidos `Pendente` sem resposta há 7 dias ou mais ou de
  alimento vencido, com motivo de sistema, autor `SYSTEM`, idempotência, concorrência com as ações das partes e execução
  manual pelo administrador (RF72, RN11, DT65, DT66).

### Modified Capabilities

- `admin/tarefas`: o requisito deixa de dizer que nenhuma tarefa existe; a execução manual passa a valer para as tarefas
  cadastradas (`unverified-accounts-cleanup` e `order-expiration`), e o cenário "Nenhuma tarefa cadastrada ainda" sai.

## Impact

- **Backend:** `jobs/` ganha `OrderExpirationService` (tarefa e registro no `JobsService`) e `DailyJobsService` (o cron das
  08:00 que roda as etapas diárias em ordem), com as constantes em `jobs.constants.ts`. Reusa `lockFood` e
  `orderStatusId` (`foods/food-order-effects.ts`), `ORDER_STATUS`, `SYSTEM_CANCELLATION_REASON` e os helpers de data do
  fuso de Brasília (`foods/food-dates.ts`). `JobsModule` não muda de dependência além do `PrismaService` que já usa. Sem
  código de erro novo.
- **Banco:** migration só com o índice `order(statusId, orderDate)`.
- **Frontend:** sem mudança de código.
- **Sem variável de ambiente nova.**
