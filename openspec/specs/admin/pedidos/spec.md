# admin/pedidos Specification

## Purpose

Permitir que o administrador acompanhe pelo painel os pedidos de toda a plataforma: listar com filtros e busca, ver o
detalhe completo somente leitura e excluir permanentemente, sem nunca alterar o status de um pedido, com toda escrita
auditada (RF54–RF56, RN13, RN46, DT61–DT64).

## Requirements

### Requirement: Acesso exclusivo do administrador às rotas de pedidos

As rotas `/admin/orders/...` SHALL exigir sessão de um usuário com o papel "Administrator". Sem sessão, a resposta SHALL
ser `401`. Com sessão de estabelecimento ou entidade, a resposta SHALL ser `403` com `code: ROLE_NOT_ALLOWED`. Id de
pedido não numérico SHALL responder `400`.

#### Scenario: Entidade tenta listar pelo painel

- **WHEN** uma entidade autenticada chama `GET /admin/orders`
- **THEN** o sistema responde `403` com `code: ROLE_NOT_ALLOWED`

#### Scenario: Exclusão sem sessão

- **WHEN** uma requisição sem sessão chama `DELETE /admin/orders/1`
- **THEN** o sistema responde `401` e não apaga nada

### Requirement: Administrador nunca altera o status de um pedido

O painel SHALL oferecer ao administrador só a listagem, o detalhe e a exclusão permanente de pedidos (RN13). As rotas
`/admin/orders/...` SHALL NOT aceitar, rejeitar, cancelar nem confirmar pedido, e a exclusão permanente SHALL NOT mudar
o status de nenhum outro pedido. As rotas de status das instituições (`/orders/...`) continuam recusando o
administrador.

#### Scenario: Nenhuma rota de status no painel

- **WHEN** o administrador chama `PATCH /admin/orders/1` ou `POST /admin/orders/1/accept`
- **THEN** o sistema responde `404` e o pedido continua com o mesmo status

#### Scenario: Administrador nas rotas das instituições

- **WHEN** o administrador chama `PATCH /orders/1/accept`
- **THEN** o sistema responde `403` com `code: ROLE_NOT_ALLOWED` e o pedido continua com o mesmo status

### Requirement: Listagem de pedidos no painel

O sistema SHALL listar todos os pedidos registrados, de qualquer instituição e em qualquer status (`Pendente`,
`Em andamento`, `Rejeitado`, `Doado` ou `Cancelado`), incluindo os excluídos logicamente e os de instituições excluídas
logicamente, de forma paginada (`page` e `pageSize`, que aceita 10, 20, 50 ou 100, com padrão 10; resposta
`{ data, total, page, pageSize }`) (RF55, DT23, DT63). Cada linha SHALL trazer o identificador do pedido, a data do
pedido, o nome do alimento (do item do catálogo), a quantidade, a unidade de medida (nome e sigla), o tipo (total ou
parcial), o status, se o pedido está excluído (`deleted`) e, para a entidade e para o estabelecimento, o identificador,
o nome público (nome fantasia ou, sem ele, razão social), a razão social e se a instituição está excluída.

A listagem SHALL aceitar o filtro de status (um dos cinco status) e o filtro de situação (ativos ou excluídos); sem o
filtro de situação, SHALL trazer os dois (DT63). A busca SHALL ser um único termo, que casa sem diferenciar maiúsculas
nem acentos qualquer trecho de: nome do alimento, razão social e nome fantasia da entidade e razão social e nome
fantasia do estabelecimento. A data do pedido SHALL casar no formato `dd/mm/aaaa`, completo ou parcial, contada no fuso
de Brasília (DT34).

A ordenação SHALL aceitar data do pedido, alimento, quantidade, status, entidade e estabelecimento (`sort` e `order`
`asc` ou `desc`); sem `sort`, a ordem SHALL ser pela data do pedido mais recente primeiro. Campo de ordenação, status ou
situação fora dos permitidos SHALL ser rejeitado com `400`.

#### Scenario: Todos os status e os excluídos na mesma listagem

- **WHEN** existem pedidos nos cinco status, um deles excluído logicamente, e o administrador lista sem filtro
- **THEN** a resposta traz os 5 pedidos e `total` 5, e o excluído vem com `deleted = true`

#### Scenario: Pedido de entidade excluída aparece no painel

- **WHEN** a entidade de um pedido `Cancelado` foi excluída logicamente
- **THEN** o pedido aparece na listagem do painel, com a entidade indicada como excluída

#### Scenario: Filtro por status

- **WHEN** o administrador lista com o filtro de status `Em andamento`
- **THEN** a resposta traz só pedidos com status `Em andamento`

#### Scenario: Filtro de excluídos

- **WHEN** o administrador lista com o filtro de situação "excluídos"
- **THEN** a resposta traz só pedidos com `deleted = true`

#### Scenario: Busca pela entidade sem acento

- **WHEN** um pedido foi feito pela entidade de nome fantasia "Associação Esperança" e o administrador busca
  "associacao esperanca"
- **THEN** o pedido aparece na resposta

#### Scenario: Busca pelo estabelecimento

- **WHEN** um pedido é de um alimento do estabelecimento de razão social "Mercado Bom Preço Ltda" e o administrador
  busca "bom preco"
- **THEN** o pedido aparece na resposta

#### Scenario: Busca pelo alimento

- **WHEN** um pedido é do alimento "Arroz, integral" e o administrador busca "arroz"
- **THEN** o pedido aparece na resposta

#### Scenario: Busca pela data do pedido

- **WHEN** um pedido foi feito às 22h de 05/11 no horário de Brasília (01h de 06/11 em UTC) e o administrador busca
  "05/11"
- **THEN** o pedido aparece na resposta, e a busca "06/11" não o traz

#### Scenario: Ordem padrão

- **WHEN** o administrador lista sem `sort`
- **THEN** os pedidos vêm da data do pedido mais recente para a mais antiga

#### Scenario: Status inválido

- **WHEN** o administrador lista com o filtro de status `Ativo`
- **THEN** o sistema responde `400`

### Requirement: Detalhe do pedido no painel

O sistema SHALL mostrar ao administrador o detalhe somente leitura de qualquer pedido, em qualquer status, excluído
logicamente ou não, e independentemente do estado lógico das instituições (RF56, DT64). O detalhe SHALL trazer: o
identificador, a data do pedido, o alimento (identificador, nome e categoria), a quantidade, a unidade de medida (nome e
sigla), o tipo (total ou parcial), o status, a data do aceite (quando houver), a data da última alteração de quantidade
(quando houver), o motivo do cancelamento e quem cancelou (quando `Cancelado`), se o pedido está excluído e, para a
entidade solicitante e para o estabelecimento doador, o identificador, o nome público, a razão social e se a
instituição está excluída. O detalhe SHALL NOT trazer contatos, endereço nem dados pessoais. Pedido inexistente SHALL
responder `404`.

#### Scenario: Detalhe de pedido cancelado pelo administrador

- **WHEN** o administrador abre um pedido cancelado pela exclusão lógica de uma entidade feita no painel
- **THEN** o detalhe traz o status `Cancelado`, o motivo escolhido, quem cancelou como `ADMINISTRATOR` e a entidade
  indicada como excluída

#### Scenario: Detalhe de pedido total com quantidade atualizada

- **WHEN** o administrador abre um pedido `Pendente` do tipo total cuja quantidade acompanhou uma edição do alimento
- **THEN** o detalhe traz o tipo total, a quantidade atual e a data da alteração

#### Scenario: Detalhe sem contatos

- **WHEN** o administrador abre um pedido `Em andamento`
- **THEN** a resposta não contém e-mail, celular nem endereço de nenhuma das instituições

#### Scenario: Pedido inexistente

- **WHEN** o administrador abre um id que não existe
- **THEN** o sistema responde `404`

### Requirement: Exclusão permanente de pedido

O administrador SHALL poder excluir permanentemente qualquer pedido, em qualquer status, excluído logicamente ou não, e
independentemente do estado lógico das instituições (RF54, DT61). A exclusão SHALL apagar o pedido numa única operação e
SHALL responder `204`. O status considerado SHALL ser o lido depois de travar o alimento e o pedido, para que um aceite,
cancelamento ou confirmação concluído antes valha. Pedido `Pendente`, `Rejeitado`, `Doado` ou `Cancelado` apagado SHALL
NOT mudar o alimento nem os outros pedidos. Se a exclusão falhar, nada SHALL mudar. Pedido inexistente, inclusive
apagado por outra exclusão concluída antes, SHALL responder `404`.

#### Scenario: Pedido doado apagado

- **WHEN** o administrador exclui permanentemente um pedido `Doado`
- **THEN** o sistema responde `204`, o pedido deixa de existir e o alimento continua com a mesma quantidade e o mesmo
  status

#### Scenario: Pedido pendente apagado deixa de contar no limite

- **WHEN** o administrador exclui permanentemente um pedido `Pendente` de uma entidade
- **THEN** o pedido deixa de existir, o estoque do alimento não muda e o pedido não conta mais nos pedidos em aberto
  da entidade (RN04, RN05)

#### Scenario: Pedido excluído logicamente

- **WHEN** o administrador exclui permanentemente um pedido com `deleted = true`
- **THEN** o sistema responde `204` e o pedido deixa de existir

#### Scenario: Duas exclusões ao mesmo tempo

- **WHEN** duas requisições de exclusão permanente do mesmo pedido chegam ao mesmo tempo
- **THEN** uma responde `204` e a outra `404`, sem erro `500`

#### Scenario: Falha na exclusão

- **WHEN** a gravação da auditoria falha durante a exclusão permanente
- **THEN** o pedido continua existindo e o alimento continua com a mesma quantidade e o mesmo status

#### Scenario: Pedido inexistente

- **WHEN** o administrador exclui permanentemente um id que não existe
- **THEN** o sistema responde `404`

### Requirement: Devolução ao estoque ao apagar pedido em andamento

Quando o pedido apagado estava `Em andamento`, a mesma operação SHALL devolver a quantidade dele ao estoque do
alimento, como no cancelamento (RN09, DT61): se o alimento estava `Reservado`, ele SHALL voltar a `Ativo`, e os pedidos
`Pendente` do tipo total do alimento SHALL passar a pedir o novo estoque, registrando a data da alteração (DT32). Os
pedidos `Pendente` do tipo parcial SHALL NOT mudar. Se o alimento está excluído logicamente, nada SHALL voltar ao estoque
(DT27). Nenhum pedido SHALL mudar de status (RN13). Se, entre a abertura do diálogo e a exclusão, o pedido deixou de
estar `Em andamento`, SHALL valer o status lido dentro da operação.

#### Scenario: Alimento reservado volta a ativo

- **WHEN** um alimento ficou `Reservado` com estoque 0 depois do aceite de um pedido de 5 un e o administrador exclui
  permanentemente esse pedido `Em andamento`
- **THEN** o pedido deixa de existir, o alimento passa a ter 5 un e volta ao status `Ativo`

#### Scenario: Estoque devolvido a alimento ativo

- **WHEN** um alimento `Ativo` tem 3 un, um pedido `Em andamento` de 2 un e um pedido `Pendente` do tipo total de 3 un,
  e o administrador exclui permanentemente o pedido `Em andamento`
- **THEN** o alimento passa a ter 5 un, continua `Ativo`, e o pedido total passa a pedir 5 un com a data da alteração
  registrada, continuando `Pendente`

#### Scenario: Pendente parcial não muda

- **WHEN** um alimento tem um pedido `Pendente` do tipo parcial de 1 un e o administrador exclui permanentemente um
  pedido `Em andamento` do mesmo alimento
- **THEN** o pedido parcial continua `Pendente` com 1 un

#### Scenario: Alimento excluído logicamente não recebe quantidade

- **WHEN** o alimento de um pedido `Em andamento` está excluído logicamente e o administrador exclui permanentemente o
  pedido
- **THEN** o pedido deixa de existir e a quantidade e o status do alimento não mudam

#### Scenario: Pedido cancelado antes da exclusão

- **WHEN** a entidade cancela um pedido `Em andamento` (devolvendo a quantidade) e, em seguida, a exclusão permanente
  do mesmo pedido, já aberta no painel, é concluída
- **THEN** o pedido deixa de existir e a quantidade foi devolvida uma única vez

#### Scenario: Exclusão e aceite de outro pedido ao mesmo tempo

- **WHEN** o administrador exclui permanentemente um pedido `Em andamento` enquanto o estabelecimento aceita outro
  pedido `Pendente` do mesmo alimento
- **THEN** as duas operações terminam sem erro `500`, e o estoque final é o inicial mais a quantidade devolvida menos a
  quantidade aceita, nunca negativo

### Requirement: Auditoria da exclusão permanente de pedido

Cada exclusão permanente feita pelo administrador SHALL gravar uma linha de auditoria `order.delete` na mesma
transação, com o administrador, a ação, o tipo `Order` e o id do pedido e a data/hora (RN46). A linha SHALL registrar o
id e o nome do alimento, o id e a razão social da entidade e do estabelecimento, o status do pedido, a quantidade com a
sigla da unidade, a data do pedido e a quantidade devolvida ao estoque (zero quando nada voltou). A linha SHALL NOT
conter nome, e-mail nem celular de responsável. Exclusão recusada SHALL NOT gerar auditoria. A linha SHALL continuar
existindo depois que o pedido deixa de existir.

#### Scenario: Exclusão de pedido em andamento auditada

- **WHEN** o administrador exclui permanentemente um pedido `Em andamento` de 2 kg cujo alimento não está excluído
- **THEN** uma linha `order.delete` é gravada com o alimento, as duas instituições, o status `Em andamento`, 2 kg, a
  data do pedido e 2 kg devolvidos

#### Scenario: Exclusão de pedido inexistente não é auditada

- **WHEN** o administrador tenta excluir um id que não existe
- **THEN** nenhuma linha `order.delete` é gravada

### Requirement: Tela de gestão de pedidos

A seção "Pedidos" do painel SHALL mostrar a tabela administrativa com busca, ordenação, itens por página, o filtro de
status e o filtro de situação, e as colunas: data do pedido, alimento, quantidade com a sigla da unidade, tipo, status,
entidade, estabelecimento e situação. A situação SHALL mostrar o selo "Excluído" para pedido com `deleted = true`. A
instituição excluída SHALL aparecer destacada na coluna dela, com a indicação "Entidade excluída" ou "Estabelecimento
excluído". Cada linha SHALL ter só as ações "Ver" e "Excluir permanentemente"; nenhuma ação de status SHALL aparecer
(RN13). O estado da busca, dos filtros e da página SHALL ficar no endereço da tela, e SHALL ser mantido depois de uma
exclusão.

#### Scenario: Seção mostra a tabela

- **WHEN** o administrador abre a seção "Pedidos"
- **THEN** a tela mostra a tabela com os pedidos de todas as instituições

#### Scenario: Selos e destaque

- **WHEN** a listagem tem um pedido excluído logicamente e um pedido de estabelecimento excluído
- **THEN** o primeiro mostra o selo "Excluído" e o segundo mostra o estabelecimento destacado com "Estabelecimento
  excluído"

#### Scenario: Sem ações de status

- **WHEN** a listagem mostra um pedido `Pendente`
- **THEN** a linha tem só as ações "Ver" e "Excluir permanentemente"

#### Scenario: Filtro mantido ao recarregar

- **WHEN** o administrador filtra por status `Doado`, busca um termo e recarrega a página
- **THEN** a tela volta com o mesmo filtro, a mesma busca e a mesma página

### Requirement: Tela de detalhe do pedido no painel

O endereço `/admin/pedidos/:id` SHALL mostrar, somente leitura, todos os dados do detalhe do pedido no painel, com o
status pelo rótulo usado pelas instituições e quem cancelou pelo papel ("Estabelecimento", "Entidade",
"Administrador" ou "Sistema"). O nome do alimento SHALL ser link para o detalhe do alimento no painel, e o nome de cada
instituição SHALL ser link para o perfil dela no painel (DT64). Quando o pedido ou uma das instituições está excluído,
a tela SHALL mostrar um aviso destacado no topo. A tela SHALL ter a ação "Excluir permanentemente" e nenhuma ação de
status. Pedido inexistente SHALL mostrar "Pedido não encontrado" com link para a listagem.

#### Scenario: Links do detalhe

- **WHEN** o administrador abre o detalhe de um pedido e clica no nome do estabelecimento
- **THEN** a interface abre o perfil do estabelecimento no painel

#### Scenario: Aviso de entidade excluída

- **WHEN** o administrador abre o detalhe de um pedido de entidade excluída logicamente
- **THEN** a tela mostra no topo o aviso de que a entidade está excluída

#### Scenario: Pedido não encontrado

- **WHEN** o administrador abre `/admin/pedidos/999999` e o pedido não existe
- **THEN** a tela mostra "Pedido não encontrado" e um link para a listagem de pedidos

### Requirement: Diálogo de exclusão permanente de pedido

Antes da exclusão permanente, o painel SHALL mostrar um diálogo com o alimento, a entidade, o estabelecimento, o status
e a quantidade do pedido, e o alerta de que a operação é irreversível e de que o histórico do pedido será perdido
(RF54). Quando o pedido está `Em andamento`, o diálogo SHALL avisar também que a quantidade volta ao estoque do
alimento. O botão de confirmar SHALL ficar desabilitado até o administrador digitar exatamente "EXCLUIR" (DT62). Ao
concluir, a interface SHALL mostrar uma mensagem de sucesso, atualizar a listagem e, quando a exclusão partiu do
detalhe, voltar para a listagem. Falha SHALL aparecer no próprio diálogo, sem fechá-lo.

#### Scenario: Botão travado até digitar a palavra

- **WHEN** o administrador abre o diálogo e digita "excluir"
- **THEN** o botão de confirmar continua desabilitado, e só habilita com "EXCLUIR"

#### Scenario: Aviso de devolução ao estoque

- **WHEN** o administrador abre o diálogo de um pedido `Em andamento`
- **THEN** o diálogo avisa que a quantidade do pedido volta ao estoque do alimento

#### Scenario: Exclusão pelo detalhe

- **WHEN** o administrador confirma a exclusão a partir do detalhe do pedido
- **THEN** a interface mostra a mensagem de sucesso e volta para a listagem de pedidos, sem o pedido apagado

#### Scenario: Pedido já apagado

- **WHEN** o administrador confirma a exclusão de um pedido que outra exclusão já apagou
- **THEN** o diálogo mostra que o pedido não foi encontrado, e a listagem é atualizada
