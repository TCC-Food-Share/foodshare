## 1. Backend: base compartilhada

- [x] 1.1 Subir o formatador de data `dd/mm/aaaa` no fuso de Brasília, hoje privado em `admin-foods.service.ts`, para `admin/lists/common/` e usar dali na 5.4 sem mudar comportamento; specs da 5.4 continuam passando (design D4)

## 2. Backend: módulo `admin/orders`

- [x] 2.1 `admin-order.dto.ts`: `ListAdminOrdersQueryDto` (`createAdminListQueryDto` com `orderDate`, `food`, `quantity`, `status`, `beneficiaryEntity`, `establishment`; `status` nos cinco nomes de `ORDER_STATUS`; `situation` `active`/`deleted`), `AdminOrderRowDto`, `PaginatedAdminOrdersDto` e `AdminOrderDetailDto` (campos do design D5, cada instituição com `{ id, publicName, companyName, deleted }`), com descrições em pt-BR
- [x] 2.2 `AdminOrdersService.list`: carrega com status, alimento (catálogo e unidade) e as duas instituições; filtros de status e situação no `where`; busca em memória (`normalizeText` no alimento e nos nomes das instituições + data do pedido `dd/mm/aaaa` no fuso de Brasília) e `paginateInMemory` com padrão `orderDate desc` (RF55, DT63, design D4)
- [x] 2.3 `AdminOrdersService.get`: detalhe de qualquer pedido, inclusive excluído e de instituição excluída, com motivo e autor do cancelamento e sem contato, endereço ou dado pessoal; `404` se não existe (RF56, DT64, design D5)
- [x] 2.4 `AdminOrdersService.remove`: transação do design D2 (`findUnique` → `404`; estabelecimento `FOR SHARE` → `lockFood` → `lockOrders({ id })` → relê → `404` se sumiu; `Em andamento` com alimento não excluído → `returnReservedQuantity`; `delete`; auditoria `order.delete` com os detalhes do design D3, incluindo `returnedQuantity`) (RF54, RN13, DT61)
- [x] 2.5 `AdminOrdersController` (`@AdminController('orders')`): `GET /`, `GET /:id` e `DELETE /:id` com `204`, id por `ParseIntPipe`; respostas documentadas em pt-BR citando RF54–RF56, RN13 e DT61–DT64; nenhuma outra rota (RN13)
- [x] 2.6 `AdminOrdersModule` registrado no `AdminModule`, com `PrismaService` e `AuditService`

## 3. Backend: testes

- [x] 3.1 Spec do service, listagem: cinco status e excluído sem filtro; pedido de entidade excluída com a indicação; filtro de status; filtro de situação; busca sem acento pelo alimento, pela entidade (razão social e nome fantasia) e pelo estabelecimento; busca pela data às 22h de 05/11 em Brasília casando "05/11" e não "06/11"; ordem padrão; `status` `Ativo`, `pageSize` e `sort` inválidos → `400`
- [x] 3.2 Spec do service, detalhe: pedido `Cancelado` com `cancelledBy = ADMINISTRATOR`, motivo e entidade excluída; pedido total com `quantityUpdatedAt`; resposta sem e-mail, celular ou endereço; inexistente → `404`
- [x] 3.3 Spec do service, exclusão sem devolução: `Pendente`, `Rejeitado`, `Doado` e `Cancelado` apagados sem mudar alimento nem outros pedidos; pedido com `deleted = true` aceito; pendente apagado deixa de contar no limite da entidade (RN04, RN05); inexistente → `404` sem auditoria
- [x] 3.4 Spec do service, exclusão com devolução: alimento `Reservado` com estoque 0 volta a `Ativo` com a quantidade do pedido; alimento `Ativo` soma a quantidade e o pendente total passa a pedir o novo estoque com `quantityUpdatedAt`; pendente parcial intacto; alimento excluído logicamente não recebe nada e auditoria com `returnedQuantity` zero; nenhum outro pedido muda de status
- [x] 3.5 Spec do service, auditoria: `order.delete` com alimento, instituições, status, quantidade com unidade, data e quantidade devolvida, sem dado de responsável; falha da auditoria → pedido e alimento intactos
- [x] 3.6 Teste no banco de teste: duas exclusões do mesmo pedido ao mesmo tempo → uma `204` e outra `404`; cancelamento pela entidade e exclusão do mesmo pedido `Em andamento` ao mesmo tempo → quantidade devolvida uma única vez; exclusão de pedido `Em andamento` e aceite de outro pendente do mesmo alimento ao mesmo tempo → estoque final consistente e nunca negativo; exclusão de pedido e exclusão lógica da entidade ao mesmo tempo → sem deadlock nem `500`
- [x] 3.7 Specs das rotas: sem sessão → `401`; instituição → `403 ROLE_NOT_ALLOWED`; id não numérico → `400`; `DELETE` com sucesso → `204` sem corpo; `PATCH /admin/orders/:id` e `POST /admin/orders/:id/accept` → `404`
- [x] 3.8 `npm run lint`, `npx tsc --noEmit` e `npm test` no backend sem erro
- [x] 3.9 Correção achada na verificação: `OrdersService.cancel` relia o pedido com `findUniqueOrThrow` depois de travar o alimento, e um pedido apagado pelo painel no meio virava `500`; agora responde `404`, com teste

## 4. Frontend: API, rótulos e listagem

- [x] 4.1 `features/orders/order-type.ts`: rótulos `TOTAL` → "Total" e `PARTIAL` → "Parcial"
- [x] 4.2 `features/admin/orders/admin-orders-api.ts`: tipos de linha e detalhe; `list`, `get`, `remove`; rótulo de quem cancelou pelo papel ("Estabelecimento", "Entidade", "Administrador", "Sistema") (design D6)
- [x] 4.3 `admin-orders-page.tsx`: `AdminTable` com busca, filtros de status e de situação, ordenação, itens por página e estado na URL (`use-admin-list-params`); colunas do spec com `OrderStatusBadge` e o rótulo de tipo; selo "Excluído"; instituição excluída destacada com "Entidade excluída" ou "Estabelecimento excluído"; só as ações "Ver" e "Excluir permanentemente", com rótulo acessível
- [x] 4.4 `ADMIN_LIST_PAGES['/admin/pedidos']` e a rota `/admin/pedidos/:id` no `router.tsx`; remover o fallback e o `AdminPlaceholderPage`, e tipar o mapa para exigir uma página por item do menu

## 5. Frontend: detalhe e exclusão

- [x] 5.1 `admin-order-detail-page.tsx`: dados do detalhe do spec, somente leitura; alimento com link para `/admin/alimentos/:id` e instituições com link para o perfil no painel; `Alert` destrutivo no topo quando o pedido ou uma instituição está excluído; só a ação "Excluir permanentemente"; `404` → "Pedido não encontrado" com link para a listagem
- [x] 5.2 `delete-order-permanently-dialog.tsx`: alimento, entidade, estabelecimento, status e quantidade; alerta de irreversível e de perda do histórico (RF54); aviso de devolução ao estoque quando `Em andamento`; botão travado até `EXCLUIR` exato; sucesso → toast, invalida a listagem e, no detalhe, `removeQueries` e volta para `/admin/pedidos`; `404` → "Pedido não encontrado" no diálogo e invalidação da listagem; demais erros no diálogo, sem fechar
- [x] 5.3 `npm run lint` e `npx tsc -b` no frontend sem erro

## 6. Documentação

- [x] 6.1 `docs/REQUISITOS.md`: acrescentar a DT61 (exclusão em qualquer status, devolução do `Em andamento` como RN09/DT32, nada para alimento excluído, nenhum status muda), a DT62 ("EXCLUIR" conferido só na tela, alerta de irreversível e aviso de devolução), a DT63 (listagem com excluídos e pedidos de instituições excluídas, filtros de status e situação, busca única, ordem padrão) e a DT64 (campos do detalhe, autor do cancelamento pelo papel para o administrador, sem contatos, links para alimento e instituições); citar as DTs nas observações do RF54 a RF56
- [x] 6.2 `docs/MODELO-DE-DADOS.md`, "Exclusões permanentes": acrescentar a ordem "Pedido (RF54)": estabelecimento `FOR SHARE` → alimento `FOR UPDATE` → pedido `FOR UPDATE` → devolução ao estoque se `Em andamento` e alimento não excluído → pedido
- [x] 6.3 Conferir que o `.env.example` não precisa de variável nova (nenhuma prevista)

## 7. Verificação ponta a ponta e fechamento

- [x] 7.1 Pela API (Scalar ou curl): listagem com filtros e busca por entidade e por data; detalhe de pedido de entidade excluída sem contatos; `DELETE` de pedido `Em andamento` com alimento `Reservado` → `204`, alimento `Ativo` com a quantidade de volta e pendente total atualizado no banco; `DELETE` de pedido `Doado` sem mudar o alimento; `audit_log` com `order.delete`
- [x] 7.2 No navegador (dev): seção "Pedidos" com tabela, filtros mantidos ao recarregar e depois da exclusão, selo "Excluído" e destaque de instituição excluída; detalhe com links para alimento e instituições e aviso de excluído; exclusão pelo detalhe e pela linha com botão travado até "EXCLUIR" e aviso de devolução em pedido `Em andamento`; nenhuma seção do menu com "em construção"; tela a 400 px sem rolagem horizontal, tema claro e escuro, sem erro no console além do `401` esperado do `/me`
- [x] 7.3 Marcar ✅ o item 5.5 em `docs/PLANO-IMPLEMENTACAO.md`
