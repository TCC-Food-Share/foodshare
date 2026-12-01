# pedidos/lembretes Specification

## Purpose

Lembrar por WhatsApp, via webhook do n8n, o estabelecimento de pedido "Pendente" no 5º dia e a entidade beneficiária de
pedido "Em andamento" no 3º e no 7º dia, com envio único por pedido e tipo, janela de recuperação, pulo de telefone fixo,
desligamento pela variável vazia e falhas isoladas (RF73, RF74, RNF17, RN42, RN43, DT67, DT68, DT70).

## Requirements

### Requirement: Lembrete do estabelecimento para pedido pendente

O sistema SHALL enviar, uma vez por dia, um lembrete por WhatsApp ao estabelecimento de cada pedido "Pendente" que
completou 5 dias sem resposta, avisando que o pedido expira em 2 dias (RF74, RN42). O destino SHALL ser o celular
institucional do estabelecimento. O lembrete SHALL valer do 5º ao 6º dia de calendário contados da data do pedido
(`orderDate`) no fuso de Brasília (DT65, DT67). Pedidos em qualquer outro status SHALL NOT receber esse lembrete.

#### Scenario: Pedido pendente no 5º dia

- **WHEN** a tarefa roda às 08:00 do dia 06, e o pedido "Pendente" foi feito às 15:00 do dia 01, horário de Brasília
- **THEN** o sistema envia o lembrete `ESTABLISHMENT_DAY_5` ao celular institucional do estabelecimento e registra o envio

#### Scenario: Pedido pendente no 4º dia

- **WHEN** a tarefa roda às 08:00 do dia 05, e o pedido "Pendente" foi feito às 00:05 do dia 01, horário de Brasília
- **THEN** nenhum lembrete é enviado para o pedido

#### Scenario: Pedido feito à noite em Brasília, já no dia seguinte em UTC

- **WHEN** a tarefa roda às 08:00 do dia 06, e o pedido "Pendente" foi feito às 22:30 do dia 01 em Brasília (dia 02 em
  UTC)
- **THEN** o lembrete é enviado, porque a data do pedido em Brasília é o dia 01

#### Scenario: Recuperação no 6º dia

- **WHEN** a tarefa roda às 08:00 do dia 07, o pedido "Pendente" foi feito no dia 01 e o lembrete do 5º dia não foi
  enviado
- **THEN** o sistema envia o lembrete `ESTABLISHMENT_DAY_5`

#### Scenario: Pedido pendente no 7º dia

- **WHEN** a tarefa de lembretes roda às 08:00 do dia 08 e encontra um pedido "Pendente" feito no dia 01, sem lembrete
  enviado
- **THEN** nenhum lembrete é enviado, porque o pedido está fora da janela

#### Scenario: Pedido já respondido

- **WHEN** a tarefa roda no 5º dia de um pedido que já está "Em andamento", "Rejeitado" ou "Cancelado"
- **THEN** nenhum lembrete do estabelecimento é enviado para o pedido

#### Scenario: Quantidade atualizada pelo estabelecimento

- **WHEN** a tarefa roda no 5º dia de um pedido "Pendente" do tipo total cuja quantidade o estabelecimento alterou no 3º
  dia (RN20)
- **THEN** o lembrete é enviado, porque a contagem parte da data do pedido

### Requirement: Lembretes da entidade para pedido em andamento

O sistema SHALL enviar, uma vez por dia, lembretes por WhatsApp à entidade beneficiária de cada pedido "Em andamento"
ainda não confirmado, pedindo a confirmação de recebimento (RF73, RN42): o lembrete `ENTITY_DAY_3` no 3º dia e o
`ENTITY_DAY_7` no 7º dia, contados da data do aceite (`acceptedAt`) em dias de calendário no fuso de Brasília (DT67). O
destino SHALL ser o celular institucional da entidade. O `ENTITY_DAY_3` SHALL valer do 3º ao 6º dia, e o `ENTITY_DAY_7`
do 7º ao 13º dia. Fora dessas janelas, nenhum lembrete da entidade SHALL ser enviado. Pedidos em qualquer outro status
SHALL NOT receber esses lembretes.

#### Scenario: Pedido em andamento no 3º dia

- **WHEN** a tarefa roda às 08:00 do dia 04, e o pedido foi aceito às 18:00 do dia 01, horário de Brasília, e continua "Em
  andamento"
- **THEN** o sistema envia o lembrete `ENTITY_DAY_3` ao celular institucional da entidade e registra o envio

#### Scenario: Pedido em andamento no 7º dia

- **WHEN** a tarefa roda às 08:00 do dia 08, o pedido foi aceito no dia 01, continua "Em andamento" e já recebeu o
  `ENTITY_DAY_3`
- **THEN** o sistema envia o lembrete `ENTITY_DAY_7` e registra o envio

#### Scenario: Pedido em andamento no 2º dia

- **WHEN** a tarefa roda às 08:00 do dia 03, e o pedido foi aceito às 00:05 do dia 01 e continua "Em andamento"
- **THEN** nenhum lembrete é enviado para o pedido

#### Scenario: Recuperação do 3º dia

- **WHEN** a tarefa roda às 08:00 do dia 06, o pedido foi aceito no dia 01, continua "Em andamento" e o `ENTITY_DAY_3`
  não foi enviado
- **THEN** o sistema envia o `ENTITY_DAY_3`

#### Scenario: Lembrete do 3º dia perdido até o 7º dia

- **WHEN** a tarefa roda às 08:00 do dia 08, o pedido foi aceito no dia 01, continua "Em andamento" e nenhum lembrete foi
  enviado
- **THEN** o sistema envia só o `ENTITY_DAY_7`, e o `ENTITY_DAY_3` não é enviado mais

#### Scenario: Pedido em andamento antigo

- **WHEN** a tarefa roda às 08:00 do dia 15, o pedido foi aceito no dia 01, continua "Em andamento" e nenhum lembrete foi
  enviado
- **THEN** nenhum lembrete é enviado, porque o pedido está fora das duas janelas

#### Scenario: Pedido já confirmado

- **WHEN** a tarefa roda no 3º dia do aceite de um pedido que já está "Doado" ou "Cancelado"
- **THEN** nenhum lembrete da entidade é enviado para o pedido

### Requirement: Cada lembrete sai no máximo uma vez

O sistema SHALL enviar cada tipo de lembrete no máximo uma vez por pedido (RN42). O envio SHALL ser registrado em
`order_reminder` só depois que o webhook responde com sucesso; sem sucesso, nada é registrado, e a execução seguinte
dentro da janela tenta de novo. Rodar a tarefa de novo no mesmo dia SHALL NOT reenviar lembrete já registrado.

#### Scenario: Segunda execução no mesmo dia

- **WHEN** a tarefa roda duas vezes no mesmo dia, e a primeira enviou e registrou o `ENTITY_DAY_3` de um pedido
- **THEN** a segunda execução não chama o webhook para esse pedido e informa zero lembretes enviados

#### Scenario: Webhook fora do ar

- **WHEN** a tarefa roda no 5º dia de um pedido "Pendente" e o webhook responde com erro ou não responde em 5 segundos
- **THEN** nada é registrado em `order_reminder`, o erro vai para o log, e a tarefa do dia seguinte (6º dia) envia o
  lembrete

#### Scenario: Status mudou durante a execução

- **WHEN** a tarefa seleciona um pedido "Em andamento" no 3º dia, e a entidade confirma o recebimento antes de o lembrete
  ser enviado
- **THEN** o lembrete não é enviado nem registrado

### Requirement: Envio pelo webhook do n8n

O sistema SHALL enviar cada lembrete chamando o webhook do n8n (`N8N_WEBHOOK_URL`) com `POST`, o header
`X-Webhook-Secret` com o valor de `N8N_WEBHOOK_SECRET` e um corpo JSON com `kind`, `phone`, `institutionName`,
`counterpartName`, `foodName`, `quantity`, `unit`, `orderId` e `orderUrl` (RNF17, RN43, DT70). O sistema SHALL NOT falar
com nenhum provedor de WhatsApp diretamente: o texto da mensagem fica no fluxo do n8n. A chamada SHALL ter timeout de 5
segundos e nenhuma nova tentativa na mesma execução. Só resposta `2xx` SHALL contar como sucesso.

#### Scenario: Payload do lembrete da entidade

- **WHEN** o sistema envia o `ENTITY_DAY_3` do pedido 123, de 2,5 kg de Arroz, da entidade "Lar Esperança" com celular
  institucional "(18) 99999-9999", doado pelo estabelecimento com nome fantasia "Padaria Pão Bom"
- **THEN** o corpo enviado é `kind: "ENTITY_DAY_3"`, `phone: "5518999999999"`, `institutionName: "Lar Esperança"`,
  `counterpartName: "Padaria Pão Bom"`, `foodName: "Arroz"`, `quantity: "2,5"`, `unit: "kg"`, `orderId: 123` e
  `orderUrl` igual a `FRONTEND_URL` seguido de `/pedidos/123`

#### Scenario: Payload do lembrete do estabelecimento

- **WHEN** o sistema envia o `ESTABLISHMENT_DAY_5` de um pedido de um estabelecimento sem nome fantasia
- **THEN** `institutionName` traz a razão social do estabelecimento, `counterpartName` traz o nome público da entidade
  solicitante, e `phone` traz o celular institucional do estabelecimento

#### Scenario: Header de segredo

- **WHEN** o sistema chama o webhook
- **THEN** a requisição leva o header `X-Webhook-Secret` com o valor de `N8N_WEBHOOK_SECRET`

#### Scenario: Quantidade inteira

- **WHEN** o pedido tem quantidade 10,00
- **THEN** `quantity` vai como `"10"`

### Requirement: Número fixo é pulado

O sistema SHALL enviar o lembrete só quando o celular institucional do destinatário tem 11 dígitos (DDD e número com
nono dígito), convertido para o formato internacional só com dígitos (`55` + DDD + número). Celular institucional com
10 dígitos (telefone fixo, sem WhatsApp, DT35) SHALL ser pulado: o webhook não é chamado, nada é registrado em
`order_reminder` e o log registra o pulo (DT68).

#### Scenario: Destinatário com telefone fixo

- **WHEN** a tarefa roda no 3º dia de um pedido "Em andamento" cuja entidade tem o celular institucional "(18) 3622-1234"
- **THEN** o webhook não é chamado para esse pedido, nada é registrado em `order_reminder` e o log registra o pulo

#### Scenario: Celular com máscara

- **WHEN** o celular institucional do destinatário está gravado como "(18) 99999-9999"
- **THEN** o webhook recebe `phone: "5518999999999"`

### Requirement: Lembretes desligados sem webhook configurado

Com `N8N_WEBHOOK_URL` vazio, o sistema SHALL tratar os lembretes como desligados: as tarefas de lembrete SHALL registrar
em log que estão desligadas, SHALL NOT chamar nenhum webhook nem registrar envio, e SHALL informar zero lembretes enviados
(RN43, P01). Com `N8N_WEBHOOK_URL` preenchido e `N8N_WEBHOOK_SECRET` ou `FRONTEND_URL` vazio, o sistema SHALL tratar os
lembretes como desligados, com log de erro de configuração. Nenhuma outra funcionalidade SHALL depender dos lembretes.

#### Scenario: Variável vazia

- **WHEN** a tarefa de lembretes roda com `N8N_WEBHOOK_URL` vazio e há pedidos no 3º e no 5º dia
- **THEN** nenhum webhook é chamado, nada é registrado em `order_reminder`, o log informa que os lembretes estão
  desligados e a tarefa informa zero lembretes enviados

#### Scenario: Segredo ausente

- **WHEN** a tarefa de lembretes roda com `N8N_WEBHOOK_URL` preenchido e `N8N_WEBHOOK_SECRET` vazio
- **THEN** nenhum webhook é chamado, e o log registra erro de configuração

#### Scenario: Ligar o webhook depois de semanas desligado

- **WHEN** `N8N_WEBHOOK_URL` é preenchido, e há pedidos "Em andamento" aceitos há 20 dias e pedidos "Pendente" feitos há
  5 dias
- **THEN** a primeira execução envia só o lembrete do 5º dia dos pendentes, e os pedidos aceitos há 20 dias não recebem
  nada

### Requirement: Falha isolada nos lembretes

A falha no envio de um lembrete SHALL gerar log de erro com o pedido e o tipo do lembrete, sem o celular, e SHALL NOT
impedir o envio dos demais lembretes da mesma execução nem afetar outra funcionalidade (RN43). Os lembretes SHALL NOT
mudar o status, a quantidade ou qualquer outro dado do pedido e do alimento.

#### Scenario: Um envio falha no meio da execução

- **WHEN** a tarefa tem três lembretes a enviar e o webhook falha no segundo
- **THEN** o primeiro e o terceiro são enviados e registrados, o segundo não é registrado, e o log registra o erro do
  segundo com o id do pedido e o tipo

#### Scenario: Pedido intacto depois do lembrete

- **WHEN** o lembrete `ENTITY_DAY_7` de um pedido "Em andamento" é enviado
- **THEN** o pedido continua "Em andamento", com a mesma quantidade, e o alimento continua com o mesmo status e estoque

### Requirement: Lembretes na tarefa diária

As tarefas de lembrete SHALL rodar dentro da tarefa diária das 08:00 no fuso `America/Sao_Paulo`, nesta ordem: expiração
de pedidos (RF72), lembrete do estabelecimento (RF74) e lembretes da entidade (RF73). A falha de uma etapa SHALL ir para o
log e SHALL NOT impedir as seguintes. Cada tarefa de lembrete SHALL registrar em log o início, o fim e quantos lembretes
enviou, pulou e não conseguiu enviar.

#### Scenario: Pedido expirado não recebe lembrete

- **WHEN** a tarefa diária roda e um pedido "Pendente" de alimento vencido está no 5º dia
- **THEN** a expiração cancela o pedido antes da etapa de lembretes, e nenhum lembrete do estabelecimento é enviado para
  ele

#### Scenario: Expiração falha

- **WHEN** a etapa de expiração falha na tarefa diária
- **THEN** o erro vai para o log, e as duas etapas de lembrete rodam mesmo assim

### Requirement: Registro dos lembretes enviados apagado com o pedido

Os registros de `order_reminder` SHALL ser apagados junto com o pedido quando ele é excluído permanentemente, inclusive
pela exclusão permanente do alimento ou da instituição (RF45, RF46, RF51, RF54), sem bloquear a exclusão.

#### Scenario: Exclusão permanente de pedido com lembrete

- **WHEN** o administrador exclui permanentemente um pedido que tem `ENTITY_DAY_3` registrado
- **THEN** o pedido é apagado e o registro do lembrete some junto
