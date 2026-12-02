# admin/tarefas Specification

## Purpose

Permitir que o administrador execute sob demanda uma tarefa agendada do sistema, para testar sem esperar o horário programado (`docs/INFRAESTRUTURA.md`, "Tarefas agendadas"). As tarefas disponíveis são a limpeza das contas não confirmadas (RN48), a expiração de pedidos (RF72) e os lembretes por WhatsApp do estabelecimento (RF74) e da entidade (RF73).

## Requirements

### Requirement: Execução manual de tarefa pelo administrador

O sistema SHALL oferecer uma operação, restrita ao administrador, que executa imediatamente uma tarefa do sistema identificada pelo nome. As tarefas cadastradas SHALL ser `unverified-accounts-cleanup` (limpeza das contas não confirmadas, RN48), `order-expiration` (expiração de pedidos, RF72), `establishment-reminders` (lembrete do estabelecimento no 5º dia de pedido "Pendente", RF74) e `entity-reminders` (lembretes da entidade no 3º e no 7º dia de pedido "Em andamento", RF73). Quando a tarefa existe, ela SHALL rodar com o mesmo efeito da execução agendada, a resposta SHALL informar o nome da tarefa e quantos registros ela afetou, e a execução SHALL ser registrada na auditoria (`job.run`). Para as tarefas de lembrete, o número afetado SHALL ser o de lembretes enviados e registrados. Quando não existe tarefa com o nome informado, a resposta SHALL ser `404` com `code: JOB_NOT_FOUND`, sem registro na auditoria. A tarefa diária que agrupa as etapas das 08:00 SHALL NOT ser exposta como tarefa própria: cada etapa é disparada pelo seu nome.

#### Scenario: Nome de tarefa inexistente

- **WHEN** um administrador pede a execução de uma tarefa com um nome que não está cadastrado
- **THEN** o sistema responde `404` com `code: JOB_NOT_FOUND` e não grava auditoria

#### Scenario: Execução da expiração de pedidos

- **WHEN** um administrador pede a execução da tarefa `order-expiration`
- **THEN** a tarefa roda na hora, a resposta traz o nome `order-expiration` e o número de pedidos cancelados, e a auditoria registra `job.run` com esse número

#### Scenario: Execução da limpeza de contas

- **WHEN** um administrador pede a execução da tarefa `unverified-accounts-cleanup`
- **THEN** a tarefa roda na hora e a resposta traz o número de contas apagadas

#### Scenario: Execução do lembrete do estabelecimento

- **WHEN** um administrador pede a execução da tarefa `establishment-reminders`, com o webhook configurado e dois pedidos "Pendente" no 5º dia
- **THEN** a tarefa roda na hora, a resposta traz o nome `establishment-reminders` e `affected` igual a 2, e a auditoria registra `job.run` com esse número

#### Scenario: Execução dos lembretes da entidade

- **WHEN** um administrador pede a execução da tarefa `entity-reminders`, com o webhook configurado
- **THEN** a tarefa roda na hora, e a resposta traz o nome `entity-reminders` e o número de lembretes enviados

#### Scenario: Execução de lembrete com os lembretes desligados

- **WHEN** um administrador pede a execução da tarefa `entity-reminders` com `N8N_WEBHOOK_URL` vazio
- **THEN** a resposta é `200` com `affected` igual a 0, nenhum webhook é chamado, e a auditoria registra `job.run` com 0

#### Scenario: Instituição tenta executar tarefa

- **WHEN** um estabelecimento ou entidade beneficiária pede a execução de uma tarefa
- **THEN** o sistema responde `403` com `code: ROLE_NOT_ALLOWED` e nada é executado
