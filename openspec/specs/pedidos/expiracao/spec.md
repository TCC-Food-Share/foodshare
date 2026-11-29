# pedidos/expiracao Specification

## Purpose

Cancelar automaticamente, uma vez por dia, os pedidos "Pendente" sem resposta há 7 dias de calendário ou mais e os de
alimento vencido, com motivo de sistema e o sistema como autor, sem efeito no estoque, de forma idempotente e segura
diante das ações das partes, com execução manual pelo administrador (RF72, RN11, DT65, DT66).

## Requirements

### Requirement: Expiração diária de pedidos pendentes

O sistema SHALL executar uma vez por dia, às 08:00 no fuso `America/Sao_Paulo`, uma tarefa que cancela os pedidos
"Pendente" de alimento vencido e os pedidos "Pendente" com 7 dias ou mais sem resposta (RF72, RN11). Cada pedido
cancelado pela tarefa SHALL passar a "Cancelado", com o motivo de sistema correspondente e com o sistema registrado como
quem cancelou (`cancelledBy = SYSTEM`, DT44). A tarefa SHALL tocar somente pedidos "Pendente"; pedidos "Em andamento",
"Rejeitado", "Doado" e "Cancelado" SHALL NOT mudar.

#### Scenario: Pedido pendente sem resposta há 7 dias

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 7 dias de calendário, de alimento não vencido
- **THEN** o pedido vira "Cancelado", com o motivo "Pedido expirado sem resposta" e o sistema como quem cancelou

#### Scenario: Pedido pendente de alimento vencido

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 2 dias, de alimento com data de vencimento anterior a
  hoje
- **THEN** o pedido vira "Cancelado", com o motivo "Alimento vencido" e o sistema como quem cancelou

#### Scenario: Pedido pendente recente de alimento válido

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 6 dias de calendário, de alimento não vencido
- **THEN** o pedido continua "Pendente", sem motivo e sem autor de cancelamento

#### Scenario: Pedido em andamento antigo de alimento vencido

- **WHEN** a tarefa roda e encontra um pedido "Em andamento" feito há 10 dias, de alimento vencido
- **THEN** o pedido continua "Em andamento"

#### Scenario: Pedidos em status finais

- **WHEN** a tarefa roda e encontra pedidos "Rejeitado", "Doado" e "Cancelado" feitos há 10 dias, de alimento vencido
- **THEN** os três continuam no mesmo status, com o motivo e o autor que já tinham

### Requirement: Contagem dos 7 dias em dias de calendário

O sistema SHALL contar os 7 dias do RF72 em dias de calendário no fuso de Brasília, a partir da data do pedido
(`orderDate`): o pedido expira quando a diferença entre a data de hoje e a data do pedido, ambas em Brasília, é de 7 dias
ou mais, qualquer que seja o horário do pedido (DT65). A alteração da quantidade de um pedido total pelo estabelecimento
(RN20) SHALL NOT reiniciar a contagem.

#### Scenario: Pedido feito no fim da tarde do dia 01

- **WHEN** a tarefa roda às 08:00 do dia 08, e o pedido "Pendente" foi feito às 15:00 do dia 01, horário de Brasília
- **THEN** o pedido é cancelado com o motivo "Pedido expirado sem resposta"

#### Scenario: Véspera do sétimo dia

- **WHEN** a tarefa roda às 08:00 do dia 07, e o pedido "Pendente" foi feito às 00:05 do dia 01, horário de Brasília
- **THEN** o pedido continua "Pendente"

#### Scenario: Pedido feito à noite em Brasília, já no dia seguinte em UTC

- **WHEN** a tarefa roda às 08:00 do dia 08, e o pedido "Pendente" foi feito às 22:30 do dia 01 em Brasília (dia 02 em
  UTC)
- **THEN** o pedido é cancelado, porque a data do pedido em Brasília é o dia 01

#### Scenario: Quantidade atualizada pelo estabelecimento

- **WHEN** a tarefa roda e encontra um pedido "Pendente" do tipo total feito há 7 dias, cuja quantidade foi atualizada
  pelo estabelecimento há 2 dias (RN20)
- **THEN** o pedido é cancelado com o motivo "Pedido expirado sem resposta"

### Requirement: Alimento vencido

O sistema SHALL considerar vencido o alimento cuja data de vencimento é anterior à data de hoje no fuso de Brasília (RN19,
DT26). No próprio dia do vencimento o alimento SHALL NOT ser tratado como vencido. Quando um pedido "Pendente" se
encaixa nas duas regras, o motivo gravado SHALL ser "Alimento vencido" (DT66).

#### Scenario: Alimento que vence hoje

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 1 dia, de alimento cuja data de vencimento é hoje
- **THEN** o pedido continua "Pendente"

#### Scenario: Alimento que venceu ontem

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 1 dia, de alimento cuja data de vencimento foi ontem
- **THEN** o pedido é cancelado com o motivo "Alimento vencido"

#### Scenario: As duas regras ao mesmo tempo

- **WHEN** a tarefa roda e encontra um pedido "Pendente" feito há 9 dias, de alimento vencido
- **THEN** o pedido é cancelado com o motivo "Alimento vencido"

#### Scenario: Vários pendentes do mesmo alimento vencido

- **WHEN** a tarefa roda e um alimento vencido tem três pedidos "Pendente", feitos há 1, 4 e 8 dias
- **THEN** os três são cancelados com o motivo "Alimento vencido"

### Requirement: Cancelamento automático sem efeito no estoque

O cancelamento de um pedido "Pendente" pela tarefa SHALL NOT alterar a quantidade disponível do alimento, o status do
alimento nem qualquer outro pedido (DT32). O pedido cancelado SHALL deixar de contar como pedido em aberto da entidade,
liberando a vaga do limite de 10 e o bloqueio de pedido duplicado (DT07).

#### Scenario: Alimento ativo com estoque

- **WHEN** a tarefa cancela o único pedido "Pendente" de um alimento "Ativo" com estoque 5
- **THEN** o alimento continua "Ativo" com estoque 5

#### Scenario: Outros pedidos do mesmo alimento

- **WHEN** a tarefa cancela um pedido "Pendente" de 8 dias de um alimento não vencido que também tem um pedido
  "Pendente" de 2 dias e um "Em andamento"
- **THEN** só o pedido de 8 dias muda; o pendente de 2 dias e o em andamento continuam como estavam, com as mesmas
  quantidades

#### Scenario: Entidade no limite de pedidos em aberto

- **WHEN** a tarefa cancela um pedido "Pendente" de uma entidade que tinha 10 pedidos em aberto
- **THEN** a entidade passa a ter 9 pedidos em aberto e pode fazer um novo pedido

#### Scenario: Novo pedido ao mesmo alimento

- **WHEN** a tarefa cancela o pedido "Pendente" de 7 dias de uma entidade para um alimento ainda válido
- **THEN** a entidade pode pedir de novo esse alimento, sem o bloqueio de pedido duplicado

### Requirement: Idempotência da expiração

A tarefa SHALL ser idempotente: rodar de novo no mesmo dia, sem que nenhum pedido novo se encaixe nas regras, SHALL NOT
alterar nenhum pedido e SHALL informar zero pedidos afetados (RN11). O motivo e o autor de um pedido já cancelado SHALL
continuar os do primeiro cancelamento.

#### Scenario: Duas execuções seguidas

- **WHEN** a tarefa roda, cancela pedidos e, em seguida, roda de novo no mesmo dia
- **THEN** a segunda execução não altera nenhum pedido e informa 0 pedidos afetados

#### Scenario: Pedido cancelado pela parte antes da tarefa

- **WHEN** a entidade cancelou um pedido de 8 dias com o motivo "Solicitação feita por engano", e depois a tarefa roda
- **THEN** o pedido continua com o motivo "Solicitação feita por engano" e a entidade como quem cancelou

### Requirement: Concorrência com as ações das partes

A tarefa SHALL tratar cada alimento numa transação própria, travando o alimento antes de ler e alterar os pedidos, na
mesma ordem do aceite, da rejeição e do cancelamento pelas partes. A transição SHALL ser condicional ao status
"Pendente". Quando uma ação das partes e a tarefa disputam o mesmo pedido, SHALL valer a primeira que travar o alimento:
a outra encontra o pedido fora de "Pendente" e não o altera (a ação das partes recebe o `409` que já existe para pedido
fora do status esperado). Uma falha ao processar um alimento SHALL ser registrada em log e SHALL NOT impedir o
processamento dos outros alimentos nem desfazer o que já foi gravado neles.

#### Scenario: Aceite ao mesmo tempo que a expiração

- **WHEN** o estabelecimento aceita um pedido "Pendente" de 7 dias no mesmo instante em que a tarefa o processa
- **THEN** o pedido termina ou "Em andamento", com o estoque descontado uma única vez, ou "Cancelado" pela tarefa, com o
  estoque intacto e o aceite recusado com `409`; nunca os dois

#### Scenario: Cancelamento pela parte ao mesmo tempo

- **WHEN** a entidade cancela um pedido "Pendente" de 7 dias no mesmo instante em que a tarefa o processa
- **THEN** o pedido fica "Cancelado" uma única vez, com o motivo e o autor de quem travou o alimento primeiro, e a outra
  operação não sobrescreve nada

#### Scenario: Falha em um alimento

- **WHEN** a tarefa processa dois alimentos com pedidos a cancelar e a transação do primeiro falha
- **THEN** os pedidos do segundo alimento são cancelados, os do primeiro continuam "Pendente" e a falha fica registrada
  no log

### Requirement: Execução manual e registro da expiração

A tarefa de expiração SHALL estar disponível para execução manual pelo administrador com o nome `order-expiration`, pela
operação de execução de tarefas (`admin/tarefas`), com o mesmo efeito da execução agendada. A resposta SHALL informar o
total de pedidos cancelados. Cada execução, agendada ou manual, SHALL registrar em log o início, o fim e quantos
pedidos foram cancelados com cada motivo. A execução agendada SHALL NOT gravar auditoria, porque não é escrita de
administrador (RN46).

#### Scenario: Execução manual

- **WHEN** um administrador dispara a tarefa `order-expiration` e há 3 pedidos a cancelar
- **THEN** os 3 pedidos são cancelados, a resposta informa 3 pedidos afetados e a auditoria registra a execução

#### Scenario: Verificação com data recuada

- **WHEN** a data de um pedido "Pendente" é recuada 7 dias direto no banco e a tarefa é disparada pela execução manual
- **THEN** o pedido vira "Cancelado" com o motivo "Pedido expirado sem resposta"

#### Scenario: Execução agendada

- **WHEN** a tarefa roda no horário agendado
- **THEN** o log registra o início, o fim e as contagens por motivo, e nada é gravado na auditoria

### Requirement: Exibição do cancelamento automático

O pedido cancelado pela tarefa SHALL aparecer para as duas partes na aba "Cancelado", com o motivo de sistema e a frase
"Este pedido foi cancelado automaticamente." (DT33), e no painel administrativo com o autor "Sistema" (DT64). O motivo
de sistema SHALL continuar indisponível para seleção no cancelamento pelas partes (RN31).

#### Scenario: Entidade vê o pedido expirado

- **WHEN** a entidade abre o detalhe de um pedido cancelado pela tarefa por expiração
- **THEN** a tela mostra o status "Cancelado", o motivo "Pedido expirado sem resposta" e "Este pedido foi cancelado
  automaticamente."

#### Scenario: Estabelecimento vê o pedido de alimento vencido

- **WHEN** o estabelecimento abre a aba "Cancelado" depois de a tarefa cancelar um pedido de alimento vencido
- **THEN** o pedido aparece com o motivo "Alimento vencido" e o autor "Automático"

#### Scenario: Administrador vê o pedido expirado

- **WHEN** o administrador abre no painel o detalhe de um pedido cancelado pela tarefa
- **THEN** o autor do cancelamento aparece como "Sistema"
