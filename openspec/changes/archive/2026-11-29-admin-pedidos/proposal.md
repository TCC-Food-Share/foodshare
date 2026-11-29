## Why

O painel ainda mostra "em construção" na seção "Pedidos", a última seção vazia do menu: o administrador não consegue
ver os pedidos da plataforma nem apagar de vez um pedido de teste ou indevido (RF54–RF56). É o item 5.5 do plano, que
depende da 3.3 (`pedidos-busca-e-contato`) e da 5.1 (`admin-administradores`), ambas em `develop`.

## What Changes

Cobre **RF54, RF55 e RF56** e a **RN13**, com as decisões novas **DT61 a DT64** (abaixo). Usa a RN09, a RN46, a DT23,
a DT27, a DT32, a DT33 e a DT34, que já valem, e acrescenta a ordem "Pedido" às exclusões permanentes de
`docs/MODELO-DE-DADOS.md`.

### Backend (módulo novo `admin/orders`, rotas `/admin/orders`)

- **Listagem (RF55, DT63):** `GET /admin/orders`, paginada (DT23), com todos os pedidos em qualquer status, inclusive
  os excluídos logicamente e os de instituições excluídas. Filtros de status (os cinco da RN01) e de situação
  (ativos ou excluídos); busca num campo único que casa sem acento o nome do alimento, a razão social e o nome
  fantasia da entidade e do estabelecimento e a data do pedido em `dd/mm/aaaa` no fuso de Brasília; ordenação por
  campo, com padrão pela data do pedido mais recente. Cada linha diz se o pedido e cada instituição estão excluídos.
- **Detalhe (RF56, DT64):** `GET /admin/orders/:id`, somente leitura, para qualquer pedido, com os campos do RF56 e
  mais: tipo (total ou parcial), unidade de medida, data do aceite e da última alteração de quantidade, motivo e autor
  do cancelamento, o campo deletado do pedido e de cada instituição e os ids do alimento e das instituições para os
  links do painel.
- **Exclusão permanente (RF54, DT61):** `DELETE /admin/orders/:id`, resposta `204`, para qualquer pedido, em qualquer
  status. Numa transação: trava o estabelecimento (`FOR SHARE`), o alimento e o pedido, nessa ordem, relê o status e
  apaga o pedido. Se o pedido estava `Em andamento`, a quantidade volta ao estoque como no cancelamento (RN09): o
  alimento `Reservado` volta a `Ativo` e os pedidos `Pendente` do tipo total passam a pedir o novo estoque (DT32). Se o
  alimento está excluído logicamente, nada volta (DT27). Nenhum outro pedido muda de status (RN13).
- **Sem rota de status:** o módulo não tem nenhuma rota que aceite, rejeite, cancele ou confirme pedido (RN13).
- **Auditoria (RN46):** `order.delete` com o alimento, as duas instituições (id e razão social), o status, a
  quantidade com a unidade, a data do pedido e a quantidade devolvida ao estoque, quando houver.

### Frontend (`features/admin/orders/`)

- **Seção "Pedidos":** tabela administrativa com busca, filtros de status e de situação, ordenação e itens por página;
  colunas de alimento, quantidade com unidade, tipo, status, entidade, estabelecimento, data do pedido e situação.
  Pedido excluído mostra o selo "Excluído"; instituição excluída aparece destacada. Ações "Ver" e "Excluir
  permanentemente". Nenhuma ação de status (RN13).
- **Detalhe** (`/admin/pedidos/:id`): todos os dados do RF56 e da DT64, somente leitura, com links para o detalhe do
  alimento (5.4) e para o perfil de cada instituição (5.2) no painel, e um aviso quando o pedido ou uma instituição
  está excluído.
- **Diálogo de exclusão permanente:** alerta de que a operação é irreversível e de que o histórico do pedido será
  perdido (RF54), o resumo do pedido, o aviso de devolução ao estoque quando o pedido está `Em andamento` e o campo
  onde o administrador digita "EXCLUIR" para liberar o botão (DT62, como a DT55 e a DT59).
- **Fim do placeholder:** com "Pedidos" pronta, nenhuma seção do menu fica "em construção"; o `AdminPlaceholderPage`
  sai do código.

### Documentação

- `docs/REQUISITOS.md`: DT61 a DT64 novas, citadas nas observações do RF54 a RF56.
- `docs/MODELO-DE-DADOS.md`: a ordem "Pedido" entra nas exclusões permanentes.
- `docs/PLANO-IMPLEMENTACAO.md`: item 5.5 marcado ✅ ao fim.

**Decisões tomadas com a dupla antes da proposta:**

- **DT61:** a exclusão permanente de pedido (RF54) vale em qualquer status. Pedido `Em andamento` apagado devolve a
  quantidade ao estoque, como o cancelamento (RN09, DT32): o alimento `Reservado` volta a `Ativo` e os pendentes do
  tipo total acompanham o novo estoque. Alimento excluído logicamente não recebe a quantidade (DT27). Sem a devolução,
  o alimento ficaria `Reservado` com estoque 0 e sem pedido para confirmar, o problema descrito na DT54. Nenhum pedido
  muda de status (RN13).
- **DT62:** o diálogo de exclusão permanente de pedido exige digitar "EXCLUIR", conferido só na tela, como a DT55 e a
  DT59.
- **DT64 (links):** o detalhe do pedido no painel tem links para o detalhe do alimento e para o perfil das duas
  instituições no painel.

**Detalhes sem RF, RN ou DT, seguindo o padrão das DT53 e DT60, registrados como DT63 e DT64:**

1. **Listagem (DT63):** inclui os pedidos excluídos logicamente (RN29) e os de instituições excluídas, com filtro de
   situação (sem filtro, os dois) e o selo "Excluído". O "status" do RF55 é filtro; a busca é um campo único, como na
   DT34 e na DT60, acrescido do nome da entidade. Ordem padrão: data do pedido mais recente primeiro.
2. **Detalhe (DT64):** "dados completos" inclui tipo, unidade, data do aceite, data da última alteração de quantidade,
   motivo e autor do cancelamento. Para o administrador, o autor aparece pelo papel ("Estabelecimento", "Entidade",
   "Administrador", "Sistema"); a restrição da DT33 de não citar "administrador" vale só para as instituições. Contatos
   e endereço não aparecem: o administrador os vê no perfil da instituição (RF48, RF57).
3. **Pedido inexistente:** `404` na leitura e na exclusão, inclusive quando outra exclusão (do pedido, do alimento ou
   da instituição) terminou antes.

### Fora desta change

- Alterar o status de um pedido pelo painel: proibido pela RN13.
- Exclusão lógica ou restauração de pedido pelo administrador: não há RF.
- Links das tabelas de pedidos do perfil da instituição (5.2) e da contagem do detalhe do alimento (5.4) para a tela
  de pedidos: a DT51 deixou essas tabelas sem link, e nenhum RF pede.
- Avisar as instituições por e-mail sobre a exclusão: fora do escopo (RN45).
- Lembretes de pedido (`OrderReminder`): entram na 6.2, com cascade na exclusão do pedido.
- Expiração pela rota de administrador: 6.1.

## Capabilities

### New Capabilities

- `admin/pedidos`: listagem, detalhe somente leitura e exclusão permanente de pedidos pelo painel, com devolução ao
  estoque do pedido `Em andamento`, auditoria e as telas correspondentes (RF54–RF56, RN13, DT61–DT64).

### Modified Capabilities

- `admin/painel`: a seção "Pedidos" deixa de mostrar o aviso de "em construção"; como era a última, o requisito das
  seções vazias passa a descrever as seções do painel, sem placeholder.

## Impact

- **Backend:** módulo novo `admin/orders` (controller, service, DTOs), registrado no `AdminModule`. Reusa
  `lockEstablishmentForShare` (`account-deletion/institution-locks.ts`), `lockFood`, `orderStatusId` e
  `returnReservedQuantity` (`foods/food-order-effects.ts`), `lockOrders` (`orders/order-locks.ts`), `AuditService`,
  `createAdminListQueryDto`, `paginateInMemory` e `normalizeText`. Sem código de erro novo. O cancelamento das
  instituições (`OrdersService.cancel`) passa a responder `404`, em vez de `500`, quando o pedido é apagado no meio.
- **Frontend:** `features/admin/orders/` (listagem, detalhe, diálogo e `admin-orders-api`), rotas `/admin/pedidos` e
  `/admin/pedidos/:id`, entrada em `ADMIN_LIST_PAGES` e remoção do `AdminPlaceholderPage`. Reusa `AdminTable`,
  `use-admin-list-params` e os rótulos de status e de tipo de pedido de `features/orders/`.
- **Banco:** sem migration.
- **Sem variável de ambiente nova.**
