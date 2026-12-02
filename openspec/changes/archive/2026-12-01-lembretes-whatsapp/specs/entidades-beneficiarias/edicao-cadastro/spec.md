## ADDED Requirements

### Requirement: Aviso de lembretes junto ao celular institucional na edição do perfil

A tela de perfil do frontend SHALL exibir, no modo edição, junto ao campo "Celular institucional", a linha de aviso "Este número receberá lembretes de pedidos por WhatsApp." (RN44, DT69). O aviso SHALL aparecer sempre, mesmo com os lembretes desligados no ambiente, e SHALL NOT bloquear nem alterar a validação do campo. O modo visualização SHALL NOT mostrar o aviso.

#### Scenario: Modo edição do perfil

- **WHEN** a entidade beneficiária abre o modo edição da tela de perfil
- **THEN** o campo "Celular institucional" mostra abaixo dele o aviso "Este número receberá lembretes de pedidos por WhatsApp."

#### Scenario: Modo visualização do perfil

- **WHEN** a entidade beneficiária vê a tela de perfil no modo visualização
- **THEN** o aviso de lembretes não aparece
