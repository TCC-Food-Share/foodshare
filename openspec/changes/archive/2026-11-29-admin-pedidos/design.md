## Context

Motivação e escopo em `proposal.md`; comportamento em `specs/admin/pedidos` e `specs/admin/painel`. O que existe hoje e
molda a solução:

- `orders/orders.service.ts` (3.1–3.3) tem o cancelamento: trava o alimento com `lockFood`, relê o pedido, confere o
  status lido depois da trava e, se o pedido estava `Em andamento`, chama `returnReservedQuantity`
  (`foods/food-order-effects.ts`). Essa função já cobre a RN09 e a DT32: ignora alimento excluído (DT27), soma a
  quantidade, volta `Reservado` → `Ativo` e chama `applyNewQuantityToPendingOrders` com o novo estoque, que atualiza os
  pendentes totais e não rejeita parcial nenhum quando o estoque só cresce.
- `account-deletion/institution-locks.ts` fixa a ordem de travas: instituição → alimentos (id crescente) → pedidos. A
  5.4 acrescentou `lockEstablishmentForShare`, que trava o estabelecimento mesmo excluído, e a exclusão permanente de
  alimento usa estabelecimento `FOR SHARE` → `lockFood` → `lockOrders`.
- `orders/order-locks.ts` tem o `lockOrders(tx, where)`, que trava pedidos em ordem de id antes de apagar; o comentário
  já cita a exclusão de pedido.
- `admin/foods/admin-foods.service.ts` (5.4) e `admin/institutions/admin-institutions.service.ts` (5.2) são o padrão do
  painel: listagem em memória com `paginateInMemory` e `normalizeText`, datas formatadas no fuso de Brasília com
  `Intl.DateTimeFormat`, DTO de query por `createAdminListQueryDto`, auditoria pelo `AuditService` dentro da transação e
  `@AdminController('<recurso>')`.
- `admin/institutions/institution-activity.ts` já monta linhas de pedido para a tabela do perfil (DT51), sem link.
- Frontend: `AdminTable`, `use-admin-list-params`, `features/orders/order-status.ts` (`ORDER_STATUSES`,
  `ORDER_STATUS_STYLES`, `OrderStatusBadge`) e os diálogos destrutivos de `features/admin/foods/` e
  `features/admin/institutions/`. A seção "Pedidos" cai hoje no `AdminPlaceholderPage`, pelo fallback
  `ADMIN_LIST_PAGES[item.to] ?? <AdminPlaceholderPage …>` do `router.tsx`. Não existe rótulo de tipo de pedido no
  frontend.

## Goals / Non-Goals

**Goals:**

- Exclusão de pedido com as mesmas garantias do cancelamento: uma transação, travas na ordem da 4.4, status relido
  depois da trava e devolução ao estoque pela mesma função do cancelamento, para as duas nunca divergirem.
- Exclusão sem deadlock com aceite, cancelamento, confirmação, exclusão de alimento e exclusões de instituição.
- Nenhum caminho de código no painel que mude status de pedido (RN13).
- Reaproveitar os helpers de `foods/`, `orders/` e do painel em vez de copiar.

**Non-Goals:**

- Busca e ordenação em SQL: o painel segue o padrão em memória da 5.2 e da 5.4 (Decisão 4).
- Links das tabelas de pedidos do perfil da instituição e do detalhe do alimento para esta tela (DT51).
- Tela de auditoria (DT09).

## Decisions

### 1. Módulo `admin/orders` separado de `orders/`

`AdminOrdersModule` (`admin/orders/`) com `AdminOrdersController` (`@AdminController('orders')`), `AdminOrdersService` e
`admin-order.dto.ts`, importado pelo `AdminModule`. Rotas:

| Rota                       | Uso                                     |
| -------------------------- | --------------------------------------- |
| `GET /admin/orders`        | listagem (RF55, DT63)                   |
| `GET /admin/orders/:id`    | detalhe somente leitura (RF56, DT64)    |
| `DELETE /admin/orders/:id` | exclusão permanente, `204` (RF54, DT61) |

O service importa `lockFood`, `orderStatusId` e `returnReservedQuantity` de `foods/`, `lockOrders` de `orders/` e
`lockEstablishmentForShare` de `account-deletion/`, sem depender do `OrdersService`, amarrado à parte autenticada
(`resolveParty`, `findOwnOrder`). Nenhuma rota de escrita além do `DELETE` (RN13). Sem `admin-order.errors.ts`: os únicos
erros são `400` de validação e `404`.

Alternativa: métodos `admin*` no `OrdersService`. Misturaria a regra de permissão das partes com a do administrador e
quebraria a separação `/admin/*` das convenções, como já se decidiu na 5.4.

### 2. Transação da exclusão permanente

```
$transaction:
  order0 = findUnique(id, select foodId, establishmentId) → 404       // só para achar as travas
  lockEstablishmentForShare(establishmentId)                           // instituição → alimento → pedido
  lockFood(foodId)
  lockOrders({ id })
  order = findUnique(id, include alimento/catálogo/unidade/status/instituições) → 404 se sumiu
  returned = 0
  se order.status = Em andamento e !order.food.deleted:
    returnReservedQuantity(tx, foodId, order.quantity); returned = order.quantity
  order.delete(id)
  audit order.delete { food, beneficiaryEntity, establishment, status, quantity, unit, orderDate, returnedQuantity }
```

- **Ordem das travas:** a mesma da 4.4 e da exclusão de alimento. Estabelecimento `FOR SHARE` espera a exclusão lógica
  ou permanente do estabelecimento (que travam `FOR UPDATE` primeiro); depois, o pedido já não existe (`404`) ou o
  alimento está excluído e não recebe quantidade. Aceite, recebimento e cancelamento travam o alimento antes do pedido,
  então disputam a mesma primeira trava e serializam. A exclusão lógica e a permanente da entidade travam a entidade e
  depois alimentos e/ou pedidos, sempre alimento antes de pedido; como a exclusão de pedido não trava a entidade, não há
  ciclo.
- **Status relido depois das travas:** é o que decide a devolução. Um cancelamento concluído antes já devolveu a
  quantidade e deixou o pedido `Cancelado`, então a exclusão não devolve de novo. Um aceite concluído antes deixou o
  pedido `Em andamento`, então a exclusão devolve o que o aceite tirou.
- **`returnReservedQuantity` sem mudança:** já ignora alimento excluído. O `returned` da auditoria repete a mesma
  condição (`!food.deleted`) para registrar zero quando nada voltou; a função não precisa passar a devolver valor.
- **Duas exclusões simultâneas:** a segunda espera a trava do alimento; depois do commit da primeira, o `findUnique`
  dentro da transação não acha o pedido → `404`.
- **`lockOrders({ id })`:** um pedido só, mas pelo mesmo helper das exclusões em lote, para manter um único ponto que
  trava pedidos `FOR UPDATE`.
- **Pedido apagado durante o cancelamento:** o `cancel` das instituições relia o pedido com
  `findUniqueOrThrow` depois de travar o alimento; quando a exclusão vence a corrida, isso virava
  `500`. Passa a reler com `findUnique` e responder `404`. Achado na verificação ponta a ponta;
  o aceite já respondia `404` e a confirmação, `409`.
- **Lembretes:** `OrderReminder` só nasce na 6.2, com cascade na exclusão do pedido; nada a apagar aqui.

Alternativa: não devolver a quantidade, como na exclusão de alimento e de instituição. Lá o alimento ou a entidade saem
juntos; aqui o alimento fica, e um `Reservado` com estoque 0 sem pedido `Em andamento` nunca mais sairia desse status
(DT61).

### 3. Auditoria

`AuditService.record(tx, …)` com `action: 'order.delete'`, `entityType: 'Order'`, `entityId: id` e detalhes:

```ts
{
  food: { id, name },
  beneficiaryEntity: { id, companyName },
  establishment: { id, companyName },
  status: 'Em andamento',
  quantity: '2.00', unit: 'kg',
  orderDate: '2026-11-05T01:00:00.000Z',
  returnedQuantity: '2.00',   // '0' quando nada voltou
}
```

Sem nome, e-mail ou celular de responsável, como a DT56 fez na exclusão de instituição. Gravada dentro da transação:
falha na auditoria desfaz a exclusão e a devolução.

### 4. Listagem em memória, como na 5.2 e na 5.4

O service carrega os pedidos com `status`, `food { catalogItem, measurementUnit }`,
`beneficiaryEntity { companyName, tradeName, deleted }` e `establishment { companyName, tradeName, deleted }`, aplica os
filtros de status e situação no `where` do Prisma e busca e ordena em memória com `paginateInMemory`:

- texto (`normalizeText`): nome do item do catálogo, razão social e nome fantasia da entidade e do estabelecimento;
- data: `orderDate` formatada em `dd/mm/aaaa` no fuso de Brasília, casando por trecho (DT34, DT63);
- `sortValues`: `orderDate`, `food`, `quantity`, `status`, `beneficiaryEntity`, `establishment` (nome público); padrão
  `orderDate desc`, desempate pelo id, como nas demais tabelas do painel.

O DTO de query estende `createAdminListQueryDto` com `status` (`IsIn` dos cinco nomes de `ORDER_STATUS`) e `situation`
(`active`/`deleted`). A formatação da data no fuso de Brasília reaproveita o helper que a 5.4 usa para as datas do
alimento; se ele estiver privado no service de alimentos, sobe para `admin/lists/common/`.

Alternativa: SQL com `unaccent` e `to_char(... AT TIME ZONE 'America/Sao_Paulo')`, como o `searchOrderIds` das
instituições. Escala melhor, mas duplica o padrão do painel; no volume do TCC a leitura em memória fica dentro do
RNF04, e a troca fica isolada no `list` do service.

### 5. Detalhe

`GET /admin/orders/:id` devolve o `AdminOrderDetailDto`: `id`, `orderDate`, `quantity`, `type`, `status`, `acceptedAt`,
`quantityUpdatedAt`, `deleted`, `cancellationReason` (nome ou `null`), `cancelledBy` (o enum ou `null`),
`food { id, name, category }`, `unit { name, abbreviation }`, e `beneficiaryEntity` e `establishment`, cada um com
`{ id, publicName, companyName, deleted }`. Sem contato, endereço ou dado pessoal: o administrador os vê no perfil da
instituição (RF48, RF57), aberto pelo link. A tela traduz `cancelledBy` pelo papel; o `cancelledByLabel` das
instituições não serve, porque esconde "administrador" (DT33).

Os links sempre têm destino: o pedido some quando o alimento ou a instituição são apagados de vez (RF51, RF45, RF46),
então pedido existente sempre tem alimento e instituições existentes, mesmo excluídos logicamente, e as telas da 5.2 e
da 5.4 mostram excluídos.

### 6. Frontend

- `features/admin/orders/`: `admin-orders-page.tsx` (tabela, filtros, ações), `admin-order-detail-page.tsx`,
  `delete-order-permanently-dialog.tsx` e `admin-orders-api.ts` (`list`, `get`, `remove`, tipos de linha e detalhe).
- `features/orders/order-type.ts`: rótulos `TOTAL` → "Total" e `PARTIAL` → "Parcial", que não existiam.
- Rótulo de quem cancelou para o painel (`ESTABLISHMENT` → "Estabelecimento", `BENEFICIARY_ENTITY` → "Entidade",
  `ADMINISTRATOR` → "Administrador", `SYSTEM` → "Sistema") em `admin-orders-api.ts` ou num `admin-order-format.ts`, como
  o `admin-food-format.ts` da 5.4.
- Rotas: `/admin/pedidos` entra em `ADMIN_LIST_PAGES`; `/admin/pedidos/:id` ao lado das rotas de alimentos no
  `router.tsx`. Com todas as seções em `ADMIN_LIST_PAGES`, o fallback e o `AdminPlaceholderPage` saem; o tipo do mapa
  passa a exigir uma página por item do menu, para uma seção nova sem página quebrar o build.
- Status pelo `OrderStatusBadge` das instituições; selo "Excluído" e destaque de instituição excluída como na 5.4
  (`text-destructive` com "Entidade excluída" ou "Estabelecimento excluído"); no detalhe, `Alert` destrutivo no topo.
- Diálogo: segue `delete-food-permanently-dialog.tsx` (alerta de irreversível e de perda do histórico, resumo do pedido,
  aviso de devolução quando `Em andamento`, campo "EXCLUIR"). Sucesso → toast, invalida a listagem e, no detalhe,
  `removeQueries` do detalhe e volta para `/admin/pedidos`. `404` → mensagem "Pedido não encontrado" no diálogo e
  invalidação da listagem.
- O diálogo decide o aviso de devolução pelo status que a tela tem; o servidor decide pelo status relido na transação
  (Decisão 2). O aviso é informativo.

## Risks / Trade-offs

- [O diálogo mostra um status antigo (ex.: `Pendente` que foi aceito no meio) e não avisa da devolução] → o servidor
  decide pelo status atual e a auditoria registra o que voltou; a listagem é invalidada depois.
- [Administrador apaga um pedido `Em andamento` por engano e a entidade perde a reserva] → alerta de irreversível,
  aviso de devolução e "EXCLUIR" digitado; a exclusão não tem volta, como pede o RF54.
- [Pedido total pendente muda de quantidade sem que a entidade tenha agido] → é o mesmo efeito do cancelamento (DT32),
  com a data da alteração registrada e mostrada nas telas das instituições.
- [Listagem em memória fica lenta com muitos pedidos] → pedidos crescem mais rápido que alimentos, mas no volume do
  TCC (milhares) ainda cabe; a troca para SQL fica isolada no `list`, sem mudar a API.

## Migration Plan

Sem migration e sem variável nova. Deploy normal do backend e do frontend; rollback é reverter o merge.

## Open Questions

Nenhuma. As três dúvidas abertas (devolução ao estoque, "EXCLUIR" e links do detalhe) foram decididas com a dupla antes
da proposta (DT61, DT62, DT64).
