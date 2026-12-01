## Context

Motivação e escopo em `proposal.md`; comportamento em `specs/pedidos/lembretes`, `specs/admin/tarefas` e nos quatro specs
de cadastro e perfil. O que existe hoje e molda a solução:

- `jobs/` (4.1, 6.1) tem o `JobsService` (registro nome → handler que devolve `{ affected }`), a
  `OrderExpirationService` (registrada como `order-expiration`, sem `@Cron` próprio) e a `DailyJobsService`, com um único
  `@Cron('0 8 * * *', { name: 'daily-jobs', timeZone: 'America/Sao_Paulo' })` que roda a lista de etapas em sequência,
  cada uma num `try/catch`. Hoje a lista tem só a expiração.
- `admin/jobs/admin-jobs.controller.ts` expõe `POST /admin/jobs/:name/run` e grava `job.run` com `{ affected }`.
- `foods/food-dates.ts` tem `BRASILIA_TIME_ZONE`, `dateInBrasilia(instant)`, `brasiliaMidnight(date)` e
  `daysBefore(date, days)`, já usados pela expiração para os cortes da DT65.
- `Order` tem `orderDate`, `acceptedAt` (preenchido no aceite desde a 3.1, com backfill), `statusId`, `deleted` e o índice
  `(statusId, orderDate)` (6.1). Não há model de lembrete.
- Instituições guardam `institutionalPhone` com máscara (`"(18) 99999-9999"`); o DTO aceita 10 ou 11 dígitos. O nome
  público é `tradeName ?? companyName` (RN36), calculado hoje em cada service que o mostra.
- O frontend monta o link `wa.me` em `lib/whatsapp.ts` (11 dígitos → `55` + dígitos; senão `null`, DT35). O backend não
  tem função de telefone.
- O backend lê variáveis direto de `process.env` (sem `ConfigModule`), como `mail/verification-code.ts` e
  `files/storage-client.ts`. `FRONTEND_URL`, `N8N_WEBHOOK_URL` e `N8N_WEBHOOK_SECRET` estão em
  `docs/INFRAESTRUTURA.md`, mas não no código nem no `.env.example`.
- Node 22 tem `fetch` e `AbortSignal.timeout` nativos; nenhuma biblioteca HTTP é necessária.

## Goals / Non-Goals

**Goals:**

- Enviar os três lembretes nas janelas da DT67, no máximo uma vez cada (RN42), pelo webhook do n8n (RNF17, RN43).
- Nenhuma falha do n8n ou da rede afeta outra funcionalidade ou outro lembrete.
- Desligar tudo com `N8N_WEBHOOK_URL` vazio, que é o estado de staging e produção até a P01.
- Testar sem número real, com um fluxo do n8n que só registra o payload.

**Non-Goals:**

- Fluxo de produção no n8n, número dedicado, texto da mensagem (P01).
- Fila, novas tentativas na mesma execução, ou confirmação de entrega da mensagem pelo WhatsApp.
- Trava entre várias instâncias do backend.
- Tela de lembretes enviados.

## Decisions

### 1. Model `OrderReminder` como em `docs/MODELO-DE-DADOS.md`

```prisma
enum OrderReminderKind {
  ENTITY_DAY_3
  ENTITY_DAY_7
  ESTABLISHMENT_DAY_5
}

model OrderReminder {
  id      Int               @id @default(autoincrement())
  orderId Int
  order   Order             @relation(fields: [orderId], references: [id], onDelete: Cascade)
  kind    OrderReminderKind
  sentAt  DateTime          @default(now())

  @@unique([orderId, kind])
  @@map("order_reminder")
}
```

`Order` ganha `reminders OrderReminder[]`. Migration `order_reminder`. O `onDelete: Cascade` faz as exclusões permanentes
(RF45, RF46, RF51, RF54), que apagam pedidos com `deleteMany`, levarem os lembretes junto sem mudar a ordem de exclusão
de `docs/MODELO-DE-DADOS.md`. Sem índice novo em `acceptedAt`: o volume do TCC é pequeno, e o filtro por `statusId` já
usa índice.

### 2. Módulo `whatsapp/`: telefone e cliente do webhook

- **`whatsapp-phone.ts`**: `toWhatsappNumber(phone: string): string | null`. Tira tudo que não é dígito; 11 dígitos →
  `'55' + dígitos`; qualquer outro tamanho → `null`. É a mesma regra do `whatsappUrl` do frontend (DT35). As duas ficam
  separadas (backend e frontend não compartilham código), com um comentário curto em cada uma dizendo que precisam
  continuar iguais, que é o caso de comentário permitido em `docs/CONVENCOES.md`. `docs/INFRAESTRUTURA.md` deixa de dizer
  "uma função única no backend faz as duas".
- **`N8nWebhookClient`** (injectable, exportado por `WhatsappModule`):
  - `config()` lê `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` e `FRONTEND_URL` (com `trim`; a barra final do `FRONTEND_URL` é
    removida) a cada execução, e devolve `{ state: 'disabled' }`, `{ state: 'misconfigured', missing: [...] }` ou
    `{ state: 'enabled', ... }`. Lido na hora, e não no construtor, para os testes trocarem o ambiente sem recriar o módulo
    e para seguir o padrão de `verification-code.ts`.
  - `send(url, secret, payload): Promise<boolean>`: `fetch(url, { method: 'POST', headers: { 'Content-Type':
'application/json', 'X-Webhook-Secret': secret }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000)
})`. `response.ok` → `true`. Status não `2xx`, timeout ou erro de rede → `false`, com log de erro contendo `kind`,
    `orderId` e o status ou a mensagem do erro, **sem** `phone` nem o segredo. Nunca lança.
  - O `fetch` entra por injeção opcional (parâmetro do construtor com valor padrão `globalThis.fetch`), para o teste usar
    um falso sem servidor HTTP.

Alternativa: chamar o `fetch` direto no service das tarefas. Separar o cliente deixa as regras de janela testáveis sem
rede e concentra num lugar o que não pode ir para o log.

### 3. Janelas da DT67

Com `today = dateInBrasilia(now)` e `from(n) = brasiliaMidnight(daysBefore(today, n))` (meia-noite de Brasília do dia
`today − n`), o pedido cuja data de referência caiu no dia `D` de Brasília tem `today − D` dias. A janela "do dia `a` ao
dia `b`" é a data de referência em `[from(b), from(a − 1))`:

| Tipo                  | Status         | Referência   | Dias   | Filtro                                 |
| --------------------- | -------------- | ------------ | ------ | -------------------------------------- |
| `ESTABLISHMENT_DAY_5` | `Pendente`     | `orderDate`  | 5 a 6  | `orderDate >= from(6)` e `< from(4)`   |
| `ENTITY_DAY_3`        | `Em andamento` | `acceptedAt` | 3 a 6  | `acceptedAt >= from(6)` e `< from(2)`  |
| `ENTITY_DAY_7`        | `Em andamento` | `acceptedAt` | 7 a 13 | `acceptedAt >= from(13)` e `< from(6)` |

Exemplo (hoje = 06): `from(6)` = 00:00 BRT do dia 00 (último do mês anterior), `from(4)` = 00:00 BRT do dia 02. Pedido do
dia 01 às 22:30 BRT (02 01:30 UTC) está antes de `from(4)` (02 03:00 UTC) e entra; pedido do dia 02 às 00:05 BRT, não. As
janelas da entidade não se sobrepõem, então um pedido nunca recebe os dois lembretes no mesmo dia: quem perdeu o
`ENTITY_DAY_3` até o 6º dia só recebe o `ENTITY_DAY_7`.

Constantes em `jobs.constants.ts`: os nomes das tarefas (`ESTABLISHMENT_REMINDERS_JOB = 'establishment-reminders'`,
`ENTITY_REMINDERS_JOB = 'entity-reminders'`) e a tabela de janelas `REMINDER_WINDOWS: Record<OrderReminderKind, { from:
number; to: number }>` (`{ 5, 6 }`, `{ 3, 6 }`, `{ 7, 13 }`).

### 4. `OrderRemindersService` em `jobs/`

Dois métodos públicos, registrados no `JobsService` no `onModuleInit` e sem `@Cron` próprio:

- `runEstablishmentReminders(now = new Date())` → tipo `ESTABLISHMENT_DAY_5`.
- `runEntityReminders(now = new Date())` → tipos `ENTITY_DAY_3` e `ENTITY_DAY_7`, nessa ordem.

Os dois passam por um mesmo laço:

```
config = client.config()
se disabled: log 'WhatsApp reminders are disabled (N8N_WEBHOOK_URL is empty).'; return { affected: 0 }
se misconfigured: log error com os nomes das variáveis faltando; return { affected: 0 }

log 'Establishment reminders started.' (ou entity)
para cada kind:
  statusId = orderStatusId(PENDING | IN_PROGRESS)
  candidatos = order.findMany({
    where: { statusId, deleted: false, <referência> dentro da janela,
             reminders: { none: { kind } },
             establishment: { deleted: false }, beneficiaryEntity: { deleted: false } },
    select: id, quantity, food.catalogItem.name, food.measurementUnit.abbreviation,
            establishment { tradeName, companyName, institutionalPhone },
            beneficiaryEntity { tradeName, companyName, institutionalPhone },
    orderBy: { id: 'asc' } })
  para cada candidato:
    destino = estabelecimento (ESTABLISHMENT_DAY_5) ou entidade (ENTITY_*)
    phone = toWhatsappNumber(destino.institutionalPhone)
    se null: skipped++, log 'Order {id}: {kind} skipped, institutional phone is not a mobile number.'; continue
    ainda = order.count({ where: { id, statusId, deleted: false } })        // releitura logo antes do envio
    se 0: continue
    ok = client.send(url, secret, payload(kind, candidato, phone, frontendUrl))
    se !ok: failed++; continue
    orderReminder.createMany({ data: [{ orderId: id, kind }], skipDuplicates: true })
      → count 1: sent++
      → erro (ex.: pedido apagado entre o envio e a gravação): log error, failed++
log 'Establishment reminders finished: {sent} sent, {skipped} skipped, {failed} failed.'
return { affected: sent }
```

- **Sem transação longa:** os lembretes não mudam status nem estoque, então a regra de transação única de
  `docs/CONVENCOES.md` não se aplica, e segurar transação aberta durante uma chamada HTTP de até 5 s travaria conexões à
  toa. Cada gravação é uma operação isolada.
- **Enviar e depois gravar**, como diz `docs/MODELO-DE-DADOS.md`: falha do webhook não grava, e a execução seguinte dentro
  da janela tenta de novo. O `skipDuplicates` (`ON CONFLICT DO NOTHING`) cobre a corrida rara de duas execuções
  simultâneas na gravação; o envio duplicado nesse caso é evitado pelo item seguinte.
- **Uma execução de lembretes por vez no processo:** o service guarda a promessa da execução em andamento; uma segunda
  chamada (rota manual durante o cron) espera a primeira terminar e só então roda, e aí já encontra os registros gravados.
  Com uma instância do backend (`docs/INFRAESTRUTURA.md`), isso basta para a RN42.
- **Releitura do status** logo antes do envio (spec "Status mudou durante a execução"): reduz a janela entre a busca e o
  envio a milissegundos. Não trava o pedido: um lembrete enviado no mesmo instante de uma confirmação não causa dano e não
  muda dado nenhum.
- **`deleted`:** pedido e instituições excluídos logicamente ficam de fora. Pela RN28 e RN29 eles não estão `Pendente` nem
  `Em andamento`; o filtro é só defesa.
- **Envio em série**, não em paralelo: volume pequeno, e o n8n com um número só não ganha nada com rajadas.

### 5. Payload

```ts
interface ReminderPayload {
  kind: OrderReminderKind;
  phone: string; // '5518999999999'
  institutionName: string; // destinatário, tradeName ?? companyName (RN36)
  counterpartName: string; // a outra instituição do pedido (DT70)
  foodName: string; // food.catalogItem.name
  quantity: string; // pt-BR, sem zeros à direita, sem separador de milhar: '2,5', '10'
  unit: string; // measurementUnit.abbreviation
  orderId: number;
  orderUrl: string; // `${FRONTEND_URL}/pedidos/${orderId}`
}
```

- A quantidade sai de `Decimal` com `Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false
})`. O payload só serve para montar a mensagem em português; o n8n não precisa formatar número.
- O nome público entra num helper `publicInstitutionName({ tradeName, companyName })` em `whatsapp/`, sem mexer nos
  services que já calculam o mesmo valor (fora do escopo).
- `orderUrl` segue a rota `/pedidos/:id` do `frontend/src/app/router.tsx`. A pessoa que abre o link sem sessão cai no
  login, como em qualquer rota protegida.

### 6. Etapas na `DailyJobsService`

A lista passa a ser `order-expiration` → `establishment-reminders` → `entity-reminders`, cada uma no `try/catch` que já
existe. A expiração antes garante que um pendente de alimento vencido no 5º dia seja cancelado e não receba lembrete. O
`DailyJobsService` recebe o `OrderRemindersService` no construtor; o `JobsModule` importa o `WhatsappModule`.

### 7. Frontend: aviso da RN44

- Texto único em `lib/whatsapp.ts`: `WHATSAPP_REMINDER_NOTICE = 'Este número receberá lembretes de pedidos por
WhatsApp.'`, ao lado do `whatsappUrl`.
- `institutional-step.tsx`: o `TextField` do celular institucional ganha o aviso como descrição (`FormDescription` do
  shadcn, ou a prop equivalente do `TextField` se já existir; senão, acrescentar a prop `description` ao `TextField`).
- `profile-form.tsx`: `FormDescription` com o mesmo texto depois do `MaskedInput` do celular institucional, antes do
  `FormMessage`. Só o modo edição usa esse formulário; o modo visualização (`profile-view.tsx`) não muda.
- O aviso aparece para os dois tipos de instituição, porque o cadastro e o perfil são compartilhados. As telas do painel
  não mudam (DT69).

### 8. Configuração e documentação

- `backend/.env.example`: `FRONTEND_URL="http://localhost:5173"`, `N8N_WEBHOOK_URL=""` e `N8N_WEBHOOK_SECRET=""`, com
  comentário curto (link nas mensagens; vazio = lembretes desligados; segredo conferido pelo fluxo do n8n).
- `docs/INFRAESTRUTURA.md`: `counterpartName` no exemplo do payload, `quantity` no formato brasileiro, nomes das tarefas
  (`establishment-reminders`, `entity-reminders`) na lista da tarefa diária e da rota manual, a janela da DT67 no lugar de
  "a tarefa do dia seguinte tenta de novo" e a frase sobre a função de telefone.

## Risks / Trade-offs

- [Mensagem enviada e gravação falha (banco fora no meio da execução)] → o lembrete sai de novo no dia seguinte, dentro da
  janela. Aceito: duplicar um lembrete é melhor do que perdê-lo, e o caso exige o banco cair entre duas operações.
- [Webhook responde `2xx` mas o n8n não entrega a mensagem] → o lembrete fica gravado como enviado. O backend só enxerga o
  webhook (RNF17); a entrega é responsabilidade do fluxo no n8n.
- [Duas instâncias do backend] → a trava em memória não vale entre processos, e um lembrete poderia sair duas vezes.
  `docs/INFRAESTRUTURA.md` já assume uma instância; com réplicas, a tarefa precisa de advisory lock.
- [Números de terceiros recebendo mensagens automáticas] → risco de banimento do número (`docs/PENDENCIAS.md`, P01). Por
  isso staging e produção ficam com a variável vazia até existir o chip dedicado.
- [Servidor parado mais tempo que a janela] → o lembrete é perdido. É a escolha da DT67: preferir perder a mandar
  lembrete velho.

## Migration Plan

1. `prisma migrate dev --name order_reminder` no ambiente local: cria o enum `OrderReminderKind` e a tabela
   `order_reminder`. Sem backfill.
2. Deploy: o Coolify aplica a migration. Staging e produção seguem com `N8N_WEBHOOK_URL` vazio; `FRONTEND_URL` deve ser
   preenchido no Coolify agora, para o dia em que os lembretes forem ligados.
3. Ao ligar (P01): preencher `N8N_WEBHOOK_URL` e `N8N_WEBHOOK_SECRET` e rodar `POST /admin/jobs/establishment-reminders/run`
   para conferir. Pela DT67, pedidos antigos não recebem nada.
4. Rollback: reverter o código. A tabela pode ficar; ninguém mais a lê.

## Open Questions

Nenhuma. As janelas (DT67), o número fixo (DT68), as telas do aviso (DT69) e o payload (DT70) foram decididos com a dupla
antes da proposta.
