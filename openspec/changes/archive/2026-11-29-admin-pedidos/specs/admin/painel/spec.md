## RENAMED Requirements

- FROM: `### Requirement: Seções ainda vazias`
- TO: `### Requirement: Seções do painel`

## MODIFIED Requirements

### Requirement: Seções do painel

Cada item do menu SHALL abrir uma seção própria, com endereço próprio sob `/admin/...`. As cinco seções do grupo **Listas padronizadas** (Categorias, Catálogo de alimentos, Unidades de medida, Motivos de cancelamento e Termos proibidos) SHALL mostrar a gestão da lista correspondente. A seção **Administradores** SHALL mostrar a gestão de administradores. A seção **Instituições** SHALL mostrar a gestão de instituições. A seção **Alimentos** SHALL mostrar a gestão de alimentos. A seção **Pedidos** SHALL mostrar a gestão de pedidos. A seção **Sugestões** SHALL mostrar a tela de sugestões. Nenhuma seção do menu SHALL mostrar aviso de funcionalidade em construção. A entrada `/admin` SHALL exibir uma página inicial com uma saudação ao administrador. Endereços `/admin/...` que não correspondem a nenhuma seção SHALL levar para `/admin`.

#### Scenario: Seção de lista padronizada

- **WHEN** o administrador abre a seção "Categorias"
- **THEN** a interface mostra a tabela de categorias, sem o aviso de "em construção"

#### Scenario: Seção de administradores

- **WHEN** o administrador abre a seção "Administradores"
- **THEN** a interface mostra a tabela de administradores, sem o aviso de "em construção"

#### Scenario: Seção de instituições

- **WHEN** o administrador abre a seção "Instituições"
- **THEN** a interface mostra a tabela de instituições, sem o aviso de "em construção"

#### Scenario: Seção de alimentos

- **WHEN** o administrador abre a seção "Alimentos"
- **THEN** a interface mostra a tabela de alimentos, sem o aviso de "em construção"

#### Scenario: Seção de pedidos

- **WHEN** o administrador abre a seção "Pedidos"
- **THEN** a interface mostra a tabela de pedidos, sem o aviso de "em construção"

#### Scenario: Seção de sugestões

- **WHEN** o administrador abre a seção "Sugestões"
- **THEN** a interface mostra a tabela de sugestões, sem o aviso de "em construção"

#### Scenario: Endereço administrativo inexistente

- **WHEN** o administrador abre um endereço `/admin/...` que não é uma seção do menu
- **THEN** a interface o leva para `/admin`
