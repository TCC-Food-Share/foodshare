# admin/tarefas Specification

## Purpose

Permitir que o administrador execute sob demanda uma tarefa agendada do sistema, para testar sem esperar o horário programado (`docs/INFRAESTRUTURA.md`, "Tarefas agendadas"). As tarefas disponíveis são a limpeza das contas não confirmadas (RN48) e a expiração de pedidos (RF72).

## Requirements

### Requirement: Execução manual de tarefa pelo administrador

O sistema SHALL oferecer uma operação, restrita ao administrador, que executa imediatamente uma tarefa do sistema identificada pelo nome. As tarefas cadastradas SHALL ser `unverified-accounts-cleanup` (limpeza das contas não confirmadas, RN48) e `order-expiration` (expiração de pedidos, RF72). Quando a tarefa existe, ela SHALL rodar com o mesmo efeito da execução agendada, a resposta SHALL informar o nome da tarefa e quantos registros ela afetou, e a execução SHALL ser registrada na auditoria (`job.run`). Quando não existe tarefa com o nome informado, a resposta SHALL ser `404` com `code: JOB_NOT_FOUND`, sem registro na auditoria. A tarefa diária que agrupa as etapas das 08:00 SHALL NOT ser exposta como tarefa própria: cada etapa é disparada pelo seu nome.

#### Scenario: Nome de tarefa inexistente

- **WHEN** um administrador pede a execução de uma tarefa com um nome que não está cadastrado
- **THEN** o sistema responde `404` com `code: JOB_NOT_FOUND` e não grava auditoria

#### Scenario: Execução da expiração de pedidos

- **WHEN** um administrador pede a execução da tarefa `order-expiration`
- **THEN** a tarefa roda na hora, a resposta traz o nome `order-expiration` e o número de pedidos cancelados, e a auditoria registra `job.run` com esse número

#### Scenario: Execução da limpeza de contas

- **WHEN** um administrador pede a execução da tarefa `unverified-accounts-cleanup`
- **THEN** a tarefa roda na hora e a resposta traz o número de contas apagadas

#### Scenario: Instituição tenta executar tarefa

- **WHEN** um estabelecimento ou entidade beneficiária pede a execução de uma tarefa
- **THEN** o sistema responde `403` com `code: ROLE_NOT_ALLOWED` e nada é executado
