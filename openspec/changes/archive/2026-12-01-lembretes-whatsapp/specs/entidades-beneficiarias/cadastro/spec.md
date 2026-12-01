## ADDED Requirements

### Requirement: Aviso de lembretes junto ao celular institucional no cadastro

O formulário de cadastro do frontend SHALL exibir, junto ao campo "Celular institucional" da etapa de dados institucionais, a linha de aviso "Este número receberá lembretes de pedidos por WhatsApp." (RN44, DT69). O aviso SHALL aparecer sempre, mesmo com os lembretes desligados no ambiente, e SHALL NOT bloquear nem alterar a validação do campo.

#### Scenario: Etapa de dados institucionais

- **WHEN** a entidade beneficiária chega à etapa de dados institucionais do cadastro
- **THEN** o campo "Celular institucional" mostra abaixo dele o aviso "Este número receberá lembretes de pedidos por WhatsApp."

#### Scenario: Erro de validação no celular institucional

- **WHEN** a entidade beneficiária preenche o celular institucional em formato inválido e tenta avançar
- **THEN** a mensagem de erro do campo aparece, e o aviso de lembretes continua visível
