# Modelo de dados — Food Share (versão final)

Este arquivo descreve o **alvo** do modelo de dados para a versão final e o
que muda em relação ao schema do MVP.

- **Fonte da verdade:** `backend/prisma/schema.prisma`. Assim que uma
  change aplicar uma parte deste arquivo, o schema passa a mandar. Não
  copie o schema inteiro para cá.
- As regras citadas (RN, DT, RF) estão em `docs/REQUISITOS.md`.
- Convenção de nomes: models e campos em inglês, tabelas em `snake_case`
  com `@@map`, como já é no MVP. No documento do TCC as tabelas aparecem
  em português; o mapeamento de nomes está no fim deste arquivo.

## Visão geral

| Model                                | Tabela                               | Situação                               | Resumo                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Role`                               | `role`                               | 🟡 dados                               | Entra o papel `Administrator` no seed                                                                                                                                                                                                                                                                                                                                                      |
| `User`                               | `user`                               | 🟡 muda                                | `personalPhone` passa a opcional (administrador não tem celular)                                                                                                                                                                                                                                                                                                                           |
| `Address`                            | `address`                            | ✅ igual                               |                                                                                                                                                                                                                                                                                                                                                                                            |
| `Establishment`                      | `establishment`                      | ✅ igual                               |                                                                                                                                                                                                                                                                                                                                                                                            |
| `BeneficiaryEntity`                  | `beneficiary_entity`                 | ✅ igual                               |                                                                                                                                                                                                                                                                                                                                                                                            |
| `Category`                           | `category`                           | 🟡 muda                                | Entra `administratorId` e `catalogItems`; `foods` saiu (2.1)                                                                                                                                                                                                                                                                                                                               |
| `FoodStatus`                         | `food_status`                        | 🟡 dados                               | Seed: `Ativo`, `Reservado`, `Inativo` (sem `Revisar`, DT16)                                                                                                                                                                                                                                                                                                                                |
| `OrderStatus`                        | `order_status`                       | 🟡 dados                               | Seed: `Pendente`, `Em andamento`, `Rejeitado`, `Doado`, `Cancelado`                                                                                                                                                                                                                                                                                                                        |
| `Food`                               | `food`                               | 🟡 muda                                | Nome/categoria vêm do catálogo; unidade vira FK; tipo de solicitação; observações                                                                                                                                                                                                                                                                                                          |
| `CancellationReason`                 | `cancellation_reason`                | 🟡 muda                                | Entra `isSystem`; `administratorId` opcional                                                                                                                                                                                                                                                                                                                                               |
| `Order`                              | `order`                              | 🟡 muda                                | Entram `type`, `acceptedAt`, `quantityUpdatedAt`, `cancelledBy`                                                                                                                                                                                                                                                                                                                            |
| `FoodCatalogItem`                    | `food_catalog_item`                  | 🆕                                     | Catálogo de alimentos (DT12)                                                                                                                                                                                                                                                                                                                                                               |
| `MeasurementUnit`                    | `measurement_unit`                   | 🆕                                     | Unidades de medida (RF59–RF62)                                                                                                                                                                                                                                                                                                                                                             |
| `ProhibitedTerm`                     | `prohibited_term`                    | 🆕                                     | Termos proibidos (RNF07, RF67–RF70)                                                                                                                                                                                                                                                                                                                                                        |
| `Suggestion`                         | `suggestion`                         | 🆕                                     | Sugestões de novas opções (RF49, RF71)                                                                                                                                                                                                                                                                                                                                                     |
| `OrderReminder`                      | `order_reminder`                     | 🆕                                     | Lembretes já enviados (RF73, RF74)                                                                                                                                                                                                                                                                                                                                                         |
| `AuditLog`                           | `audit_log`                          | 🆕                                     | Auditoria das ações do administrador (RNF14)                                                                                                                                                                                                                                                                                                                                               |
| `AccessLog`                          | `access_log`                         | 🆕                                     | Registro de toda requisição à API, com usuário e IP (RNF13, DT19)                                                                                                                                                                                                                                                                                                                          |
| `Session`, `Account`, `Verification` | `session`, `account`, `verification` | 🟡 `Verification.id` vira `Int` serial | Tabelas do better-auth. Os códigos do `emailOTP` (recuperação e confirmação) ficam em `verification` (DT03). O better-auth roda com `generateId: 'serial'` e converte o `id` para número; com `id` em UUID, consumir o código falhava. `Session.id` e `Account.id` continuam UUID: nenhum fluxo usado os apaga ou altera pelo `id`, mas um fluxo novo que faça isso precisa da mesma troca |

`CodigoVerificacao`, do modelo do TCC, **não existe** (DT03).

## Enums novos

Decisão DT18. Para domínios fixos que o código usa em `if`/`switch`, o
modelo usa enum do Prisma: o TypeScript acusa valor errado antes de rodar, e
valor novo vira uma migration gerada pelo Prisma. `FoodStatus` e `OrderStatus` continuam como tabelas de domínio,
como no MVP.

| Enum                | Valores                                                                    | Usado em             |
| ------------------- | -------------------------------------------------------------------------- | -------------------- |
| `FoodRequestType`   | `TOTAL_ONLY`, `PARTIAL_ONLY`, `TOTAL_OR_PARTIAL`                           | `Food.requestType`   |
| `OrderType`         | `TOTAL`, `PARTIAL`                                                         | `Order.type`         |
| `OrderCancelledBy`  | `ESTABLISHMENT`, `BENEFICIARY_ENTITY`, `ADMINISTRATOR`, `SYSTEM`           | `Order.cancelledBy`  |
| `SuggestionType`    | `CATEGORY`, `FOOD_CATALOG_ITEM`, `MEASUREMENT_UNIT`, `CANCELLATION_REASON` | `Suggestion.type`    |
| `SuggestionStatus`  | `PENDING`, `APPROVED`, `REJECTED`                                          | `Suggestion.status`  |
| `OrderReminderKind` | `ENTITY_DAY_3`, `ENTITY_DAY_7`, `ESTABLISHMENT_DAY_5`                      | `OrderReminder.kind` |

O texto em português que aparece na tela ("Somente total", "Pendente" etc.)
fica no frontend, não no banco.

## Mudanças nos models existentes

### `Role` — só dados

- Seed acrescenta `Administrator`, além de `Establishment` e `BeneficiaryEntity`.

### `User`

| Campo           | Mudança                                                                                                                                                                                                           | Motivo                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `personalPhone` | `String` → `String?` (continua `@unique`)                                                                                                                                                                         | O administrador (RF29) não informa celular. O Postgres aceita vários `NULL` numa coluna única. A obrigatoriedade para instituições fica no DTO.      |
| `emailVerified` | `@default(true)` → `@default(false)`                                                                                                                                                                              | RN47: toda conta nasce não confirmada. O better-auth já gravava `false` no cadastro; o padrão evita conta confirmada sem querer num `create` direto. |
| relações        | `+ categories`, `+ catalogItems`, `+ measurementUnits`, `+ prohibitedTerms` (como `administrator`); `+ suggestions` (como `requester`) e `+ reviewedSuggestions` (como `reviewer`); `+ auditLogs`; `+ accessLogs` | Relações nomeadas de cada tabela nova                                                                                                                |

A imagem continua opcional no banco. A obrigatoriedade (RF01, RF02, RF29)
fica no DTO.

### `Category`

| Campo             | Mudança                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `administratorId` | `+ Int?`, FK `User`, relação `"CategoryAdministrator"`. `NULL` nas categorias do seed.     |
| `catalogItems`    | `+ FoodCatalogItem[]`. A categoria se liga ao catálogo.                                    |
| `foods`           | Saiu na 2.1, junto com `Food.categoryId`. A categoria do alimento vem do item do catálogo. |

### `FoodStatus` / `OrderStatus` — só dados

- `FoodStatus` seed: `Ativo`, `Reservado`, `Inativo`. Não existe `Revisar`: não há aprovação manual de alimentos (DT16).
- `OrderStatus` seed: `Pendente`, `Em andamento`, `Rejeitado`, `Doado`, `Cancelado`.
- Todo acesso por nome de status passa por uma constante única no backend
  (ex.: `ORDER_STATUS.IN_PROGRESS = 'Em andamento'`). Nada de string solta
  espalhada no código.

### `Food`

Aplicado na 2.1 (`cadastro_alimento_padronizado`). A migration exige a
tabela `food` vazia: staging e produção foram recriados antes do deploy.

| Campo                     | Mudança                       | Regra                                                                                 |
| ------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| `name`                    | **sai**                       | RN16: o nome vem do item do catálogo                                                  |
| `categoryId` / `category` | **sai**                       | RN16: a categoria vem do item do catálogo                                             |
| `quantityUnit`            | **sai**                       | Substituído por `measurementUnitId`                                                   |
| `catalogItemId`           | `+ Int`, FK `FoodCatalogItem` | RF14                                                                                  |
| `measurementUnitId`       | `+ Int`, FK `MeasurementUnit` | RF14                                                                                  |
| `requestType`             | `+ FoodRequestType`           | RF14, RN17                                                                            |
| `notes`                   | `+ String? @db.VarChar(2000)` | Observações, opcional (DT06). Passa pela validação do RNF07                           |
| `image`                   | `String?` → `String`          | RF14: obrigatória. Guarda a **chave do objeto no MinIO**, não uma URL (ver "Imagens") |
| `publishedAt`             | sem mudança (`DateTime`)      | Data do cadastro, preenchida pelo servidor (RN25). O alimento nasce `Ativo`           |
| `quantity`                | sem mudança (`Decimal(10,2)`) | É o **estoque disponível**: o aceite desconta dele (RN07)                             |

Índices: `@@index([statusId, deleted])` para a listagem pública (RF20) e
`@@index([establishmentId, statusId])` para "Meus Alimentos" (RF19).

**Busca sem acento (RF20).** A busca do MVP usa `unaccent` com `$queryRaw`
sobre `food.name`. Com a saída de `name`, a consulta passa a fazer `JOIN` com
`food_catalog_item` e aplicar `unaccent` em `food_catalog_item.name`.

### `CancellationReason`

| Campo             | Mudança                     | Regra                                                                                     |
| ----------------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| `isSystem`        | `+ Boolean @default(false)` | RN31: motivos de sistema não aparecem para seleção e não podem ser editados nem excluídos |
| `administratorId` | `Int` → `Int?`              | Motivos do seed (inclusive os de sistema) não têm administrador                           |

Seed:

- **Motivos de sistema** (`isSystem = true`): "Conta encerrada pela instituição", "Pedido expirado sem resposta", "Alimento vencido".
- **Motivos comuns:** "Não poderei retirar no prazo", "Alimento não está mais disponível", "Solicitação feita por engano", "Outro". A lista final é validada pela dupla.

Os três motivos de sistema são buscados pelo nome através de uma constante no backend, como os status.

### `Order`

| Campo               | Mudança                       | Regra                                                                                                     |
| ------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `type`              | `+ OrderType`                 | RN03, RN20: o pedido total acompanha o estoque                                                            |
| `acceptedAt`        | `+ DateTime?`                 | Preenchido no aceite. Base dos lembretes da entidade (RF73)                                               |
| `quantityUpdatedAt` | `+ DateTime?`                 | Preenchido quando um pedido total muda de quantidade por alteração de estoque (RN20). Mostrado no detalhe |
| `orderDate`         | sem mudança                   | Base da expiração de 7 dias (RF72) e do lembrete do estabelecimento (RF74)                                |
| `cancelledBy`       | `+ OrderCancelledBy?`         | DT33: quem cancelou. Preenchido só em pedido `Cancelado`, junto do motivo                                 |
| relações            | `+ reminders OrderReminder[]` |                                                                                                           |

Índices: `@@index([beneficiaryEntityId, statusId])` para o limite de 10 e a
duplicidade (RN04, RN05); `@@index([foodId, statusId])` para as rejeições
automáticas (RN07, RN08, RN20); `@@index([statusId, orderDate])` para a
tarefa de expiração (RF72).

Aplicado na 2.2 (`meus_alimentos`): `type`, `quantityUpdatedAt` e o índice
`(foodId, statusId)`. A migration preenche `type` nos pedidos que já existem:
pedido `Pendente` com a quantidade igual ao estoque, em alimento que não é
`Somente parcial`, vira total; o resto vira parcial.

Aplicado na 3.1 (`pedido_tipo_e_reserva`): `acceptedAt` e o índice
`(beneficiaryEntityId, statusId)`. A migration preenche `acceptedAt` com o
`updatedAt` dos pedidos `Em andamento` que já existem, porque nada altera um
pedido depois do aceite. Os pedidos `Doado` antigos ficam com `null`. O índice
`(statusId, orderDate)` continua para a 6.1.

Aplicado na 3.2 (`cancelar_pedido`): o enum `OrderCancelledBy` e `cancelledBy`.
A migration preenche `ESTABLISHMENT` nos pedidos `Cancelado` que já existem,
porque até ali só a exclusão de alimento (RF16) cancelava. Os quatro valores
entram de uma vez: a 3.2 grava `ESTABLISHMENT` e `BENEFICIARY_ENTITY`, e as
changes 4.4, 5.3 e 6.1 gravam o valor de cada fluxo delas. A 4.4 grava a parte
que excluiu a própria conta, `ESTABLISHMENT` ou `BENEFICIARY_ENTITY` (DT44).

Aplicado na 6.1 (`order_status_order_date_index`): o índice
`(statusId, orderDate)`, usado pela tarefa de expiração (RF72) e, na 6.2,
pelo lembrete do estabelecimento (RF74). Os pedidos cancelados pela tarefa
gravam `cancelledBy = SYSTEM` (DT44).

## Listas padronizadas: regras comuns

- **Nome único sem maiúsculas e sem acentos (RN37):** além do `@unique`
  simples, cada lista tem um índice único sobre
  `lower(immutable_unaccent(<campo>))`, criado à mão na migration
  `listas_padronizadas`. Vale para `category.name`,
  `food_catalog_item.name`, `measurement_unit.name` e `abbreviation`,
  `cancellation_reason.name` e `prohibited_term.term`.
  - `immutable_unaccent` é uma função SQL `IMMUTABLE` que chama
    `unaccent` com o dicionário fixo. O `unaccent` puro não pode ir em
    índice.
  - O Prisma não representa índice de expressão, mas também não tenta
    apagá-lo nas migrations seguintes (conferido na 1.1).
  - A violação chega ao service como erro de unicidade do Prisma
    (`P2002`), que a 1.3 traduz em `409`.
- **Administrador criador:** todo `administratorId` das listas (e o
  `reviewerId` da sugestão) usa `onDelete: SetNull`, como o `AuditLog`. A
  exclusão permanente de um administrador (RF31) não apaga opções em uso.

## Models novos

### `FoodCatalogItem` → `food_catalog_item`

| Campo                     | Tipo                                   | Observação                    |
| ------------------------- | -------------------------------------- | ----------------------------- |
| `id`                      | `Int @id @default(autoincrement())`    |                               |
| `name`                    | `String @unique @db.VarChar(200)`      |                               |
| `categoryId`              | `Int`, FK `Category`                   | P1: o item define a categoria |
| `administratorId`         | `Int?`, FK `User`, `onDelete: SetNull` | `NULL` nos itens do seed      |
| `createdAt` / `updatedAt` | padrão                                 |                               |
| `foods`                   | `Food[]`                               |                               |

### `MeasurementUnit` → `measurement_unit`

| Campo                     | Tipo                                   | Observação                                    |
| ------------------------- | -------------------------------------- | --------------------------------------------- |
| `id`                      | `Int @id @default(autoincrement())`    |                                               |
| `name`                    | `String @unique @db.VarChar(50)`       | "Quilograma"                                  |
| `abbreviation`            | `String @unique @db.VarChar(10)`       | "kg"                                          |
| `allowsFraction`          | `Boolean @default(false)`              | RN03: quantidade com até 2 casas só se `true` |
| `administratorId`         | `Int?`, FK `User`, `onDelete: SetNull` |                                               |
| `createdAt` / `updatedAt` | padrão                                 |                                               |
| `foods`                   | `Food[]`                               |                                               |

Seed:

| Nome       | Sigla | Aceita fração |
| ---------- | ----- | ------------- |
| Unidade    | un    | não           |
| Quilograma | kg    | sim           |
| Grama      | g     | não           |
| Litro      | L     | sim           |
| Mililitro  | mL    | não           |
| Caixa      | cx    | não           |
| Pacote     | pct   | não           |
| Dúzia      | dz    | não           |

### `ProhibitedTerm` → `prohibited_term`

| Campo                     | Tipo                                   | Observação                                     |
| ------------------------- | -------------------------------------- | ---------------------------------------------- |
| `id`                      | `Int @id @default(autoincrement())`    |                                                |
| `term`                    | `String @unique @db.VarChar(100)`      | Gravado já normalizado: minúsculo e sem acento |
| `administratorId`         | `Int?`, FK `User`, `onDelete: SetNull` |                                                |
| `createdAt` / `updatedAt` | padrão                                 |                                                |

A validação do RNF07 normaliza o texto do usuário da mesma forma antes de
comparar. Links e URLs são bloqueados por regex, sem depender desta tabela.

### `Suggestion` → `suggestion`

| Campo                     | Tipo                                 | Observação                    |
| ------------------------- | ------------------------------------ | ----------------------------- |
| `id`                      | `Int @id @default(autoincrement())`  |                               |
| `type`                    | `SuggestionType`                     |                               |
| `text`                    | `String @db.VarChar(200)`            | Passa pela validação do RNF07 |
| `status`                  | `SuggestionStatus @default(PENDING)` |                               |
| `requesterId`             | `Int`, FK `User`                     | Quem sugeriu                  |
| `reviewerId`              | `Int?`, FK `User`                    | Administrador que decidiu     |
| `reviewedAt`              | `DateTime?`                          |                               |
| `createdAt` / `updatedAt` | padrão                               |                               |

Aprovar cria a opção na lista correspondente, na mesma transação que muda o
status. A sugestão não guarda a opção criada.

### `OrderReminder` → `order_reminder`

| Campo     | Tipo                                   | Observação                                                                          |
| --------- | -------------------------------------- | ----------------------------------------------------------------------------------- |
| `id`      | `Int @id @default(autoincrement())`    |                                                                                     |
| `orderId` | `Int`, FK `Order`, `onDelete: Cascade` |                                                                                     |
| `kind`    | `OrderReminderKind`                    |                                                                                     |
| `sentAt`  | `DateTime @default(now())`             |                                                                                     |
|           | `@@unique([orderId, kind])`            | RN42: cada lembrete sai no máximo uma vez. A tarefa pode rodar de novo sem duplicar |

A linha só é gravada depois que o webhook do n8n responde com sucesso. Se
ele falhar, a próxima execução tenta de novo, dentro da janela do lembrete
(DT67).

Aplicado na 6.2 (`order_reminder`): o enum `OrderReminderKind`, a tabela e
`Order.reminders`. O `onDelete: Cascade` faz as exclusões permanentes de
pedido, alimento e instituição levarem os lembretes junto, sem mudar a ordem
de exclusão.

### `AuditLog` → `audit_log`

| Campo             | Tipo                                   | Observação                                                                     |
| ----------------- | -------------------------------------- | ------------------------------------------------------------------------------ |
| `id`              | `Int @id @default(autoincrement())`    |                                                                                |
| `administratorId` | `Int?`, FK `User`, `onDelete: SetNull` | Ver nota abaixo                                                                |
| `action`          | `String @db.VarChar(50)`               | Formato `recurso.ação`, ex.: `food.approve`, `order.delete`, `category.update` |
| `entityType`      | `String @db.VarChar(50)`               | ex.: `Food`                                                                    |
| `entityId`        | `String @db.VarChar(50)`               | Texto, para aceitar qualquer id                                                |
| `details`         | `Json?`                                | Dados relevantes da ação (ex.: campos alterados). Nunca senha                  |
| `createdAt`       | `DateTime @default(now())`             |                                                                                |

Nota: a exclusão permanente de um administrador (RF31) não pode apagar a
auditoria dele. Por isso `administratorId` é `Int?` com
`onDelete: SetNull`, e o nome e o e-mail do administrador vão também em
`details` no momento da ação.

### `AccessLog` → `access_log`

Decisão DT19. Uma linha por requisição atendida pela API (RNF13).

| Campo        | Tipo                                   | Observação                                                          |
| ------------ | -------------------------------------- | ------------------------------------------------------------------- |
| `id`         | `Int @id @default(autoincrement())`    |                                                                     |
| `userId`     | `Int?`, FK `User`, `onDelete: SetNull` | Usuário autenticado, quando houver (inclusive no login e no logout) |
| `method`     | `String @db.VarChar(10)`               |                                                                     |
| `path`       | `String @db.VarChar(500)`              | Sem a query string                                                  |
| `statusCode` | `Int`                                  |                                                                     |
| `durationMs` | `Int`                                  |                                                                     |
| `ipAddress`  | `String? @db.VarChar(45)`              | IP do cliente (o Express confia em um salto de proxy, o Traefik)    |
| `userAgent`  | `String? @db.VarChar(500)`             |                                                                     |
| `createdAt`  | `DateTime @default(now())`             |                                                                     |

Índices: `@@index([createdAt])` e `@@index([userId])`.

- Ficam de fora: `OPTIONS`, `/health`, `/docs`, `/openapi` e o favicon.
- Nunca guarda corpo, cookie, cabeçalho de autenticação nem query string.
- A gravação é feita depois da resposta, sem atrasá-la; falha só gera log de erro.
- Retenção: ainda não definida (`docs/PENDENCIAS.md`).

## Imagens (MinIO)

- O banco guarda a **chave do objeto** (ex.: `foods/3f2a…c1.webp`,
  `users/9b1e…7a.png`), nunca uma URL completa. Assim, trocar domínio ou
  bucket não exige migração de dados.
- O MinIO do staging não tem domínio público (`docs/INFRAESTRUTURA.md`),
  então o navegador não consegue buscar a imagem direto nele. O backend
  expõe uma rota que lê o objeto pela rede interna e devolve o arquivo:
  `GET /files/:folder/:name`, com cache HTTP. As respostas da API montam a
  URL a partir da chave.
- Trocar a imagem grava a nova antes da transação e apaga a anterior
  **depois** do commit. Se a transação falhar, a nova é apagada e a anterior
  continua valendo.
- Limites de upload: RN41.
- Excluir permanentemente um alimento, usuário ou instituição (RF31, RF45,
  RF46, RF51) apaga também o objeto no MinIO, **depois** do commit da
  transação no banco.

## Recuperação de senha e confirmação de e-mail (DT03, DT17, DT39)

- **Sem tabela nova.** O plugin `emailOTP` grava o código em `verification`,
  com o identificador `forget-password-otp-<email>` (recuperação) ou
  `email-verification-otp-<email>` (confirmação, RF75).
- Configuração do plugin: `otpLength: 6`, `expiresIn: 600`, `allowedAttempts: 3`
  (RN33, DT37), `overrideDefaultEmailVerification: true` (a confirmação usa
  código, não link).
- **Limite de solicitações (RNF11):** só configuração nativa do better-auth,
  sem código em volta da rota:

  ```ts
  rateLimit: {
    customRules: {
      '/email-otp/request-password-reset': { window: 600, max: 1 },
      '/send-verification-email': { window: 600, max: 1 },
    },
  },
  ```

  A segunda regra limita o reenvio do código de confirmação (RN47).

  - O rate limit do better-auth vem desligado fora de produção. Para testar
    em dev, ligar com `rateLimit.enabled: true`.
  - O armazenamento padrão é em memória e zera a cada redeploy. Para este
    caso, isso é aceitável.
  - Ficam desabilitadas (`disabledPaths`) as rotas do plugin que não são
    usadas: `/forget-password/email-otp` (deprecada), `/sign-in/email-otp`,
    `/email-otp/send-verification-otp` (geraria código de recuperação fora
    do limite), `/email-otp/request-email-change` e `/email-otp/change-email`.
    O `disabledPaths` só vale para HTTP: a chamada interna que o cadastro e o
    reenvio fazem continua funcionando.

- O envio usa o Resend (DT04), e o `sendVerificationOTP` não fica esperando o
  envio terminar (recomendação da doc do plugin contra timing attack).

## Unicidade entre estabelecimento e entidade (RN26)

`institutionalEmail`, `institutionalPhone` e `cnpj` são `@unique` **em
cada tabela**. Isso não impede o mesmo CNPJ num estabelecimento e numa
entidade. A checagem entre as duas tabelas fica no service, dentro da
transação do cadastro e da edição (como o MVP já faz no cadastro).
`User.email` e `User.personalPhone` já são únicos globalmente.

## Exclusões permanentes (RF31, RF45, RF46, RF51, RF54)

As relações não têm cascade (exceto as do better-auth e `OrderReminder`).
Cada exclusão permanente apaga os dependentes explicitamente, em uma
transação, nesta ordem:

- **Estabelecimento (RF45):** só depois da exclusão lógica (DT54). Trava o
  estabelecimento (`FOR UPDATE`) → lembretes e pedidos dos alimentos e
  pedidos restantes (travados em ordem de id) → alimentos → sugestões feitas
  pela conta (`Suggestion.requesterId`) → estabelecimento → endereço →
  códigos em `verification` → usuário (sessões e contas em cascata) →
  imagens do responsável e dos alimentos no MinIO depois do commit.
- **Entidade (RF46):** só depois da exclusão lógica (DT54). Trava a entidade
  (`FOR UPDATE`) → pedidos (travados em ordem de id) → sugestões feitas pela
  conta → entidade → endereço → códigos em `verification` → usuário →
  imagem do responsável no MinIO depois do commit.
  Nas regras de estoque, um pedido `Em andamento` apagado **não** devolve
  quantidade: o estoque já saiu do alimento.
- **Alimento (RF51):** vale para qualquer alimento, com pedidos de qualquer status (DT59).
  Trava o estabelecimento (`FOR SHARE`) → alimento (`FOR UPDATE`) → pedidos (travados em
  ordem de id) → pedidos → alimento → imagem no MinIO depois do commit. Pedido apagado não
  devolve quantidade: o estoque sai com o alimento.
- **Pedido (RF54):** vale para qualquer pedido, em qualquer status (DT61). Trava o
  estabelecimento (`FOR SHARE`) → alimento (`FOR UPDATE`) → pedido (`FOR UPDATE`) → relê o
  status → se `Em andamento` e o alimento não está excluído, devolve a quantidade ao estoque
  (RN09, DT32) → pedido.
- **Conta não confirmada (RN48, tarefa de hora em hora):** trava a linha do
  usuário com `emailVerified = false` (`FOR UPDATE`) → instituição →
  endereço → códigos em `verification` → usuário (sessões e contas em
  cascata) → imagem no MinIO depois do commit. Se a conta foi confirmada no
  meio, nada é apagado.

## Seed

`prisma/seed.ts` continua idempotente (`upsert` por nome) e passa a criar,
nesta ordem:

1. Papéis (`Establishment`, `BeneficiaryEntity`, `Administrator`).
2. Status de alimento e de pedido (acima).
3. Categorias (as 8 do MVP).
4. Unidades de medida (tabela acima).
5. Motivos de cancelamento (de sistema e comuns).
6. Termos proibidos: lista inicial curta, validada pela dupla.
7. Catálogo de alimentos: lido de `prisma/seed-data/food-catalog.ts`, gerado
   pela curadoria da TACO (DT12), cada item com a categoria dele.
   - Fonte: Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição,
     NEPA/Unicamp, na planilha publicada pelo NEPA (597 alimentos). A
     reprodução é permitida com citação da fonte.
   - Resultado: 234 itens com nome natural, sem variações de preparo e sem
     bebidas alcoólicas. Os alimentos preparados ficam em "Perecíveis", e
     "Outros" não recebe nenhum item da TACO.
   - A lista com o número TACO de cada item está na change arquivada
     `catalogo-taco` (`catalogo-revisao.md`). Só o nome entra no banco.
   - O seed não altera itens existentes. Por isso a migration
     `catalogo_taco_refeicao_pronta` move "Refeição pronta", do catálogo
     provisório da 1.1, de "Outros" para "Perecíveis".
8. **Primeiro administrador**, a partir de `SEED_ADMIN_NAME`,
   `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD`. É criado pelo contexto
   interno do better-auth (`internalAdapter` + `password.hash`, para o hash
   sair igual ao do login), já com `emailVerified = true` e sem enviar o
   código de confirmação (DT39), só se ainda não existe nenhum usuário com
   papel `Administrator`. Sem as variáveis,
   este passo é pulado com um aviso.

## Migração a partir do MVP

Decisão P02: os dados do MVP são de teste. A migração **não converte
dados**; o banco de cada ambiente é recriado (local: `prisma migrate
reset`; staging: limpar o banco no Coolify e deixar o deploy rodar
`migrate deploy` + seed).

- As mudanças de schema continuam entrando por migrations normais, uma por
  change, na ordem do plano. Nada de editar migrations antigas.
- Como `OrderStatus` e `FoodStatus` são tabelas de domínio, a troca dos
  nomes de status é só de seed e de código. O seed passa a criar os nomes
  novos, e a limpeza do banco remove os antigos (`Aceito`, `Recebido`).
- Exceção: a produção não foi recriada e os dados de teste de lá devem ser
  mantidos. A migration `20261021120000_order_status_final_names` renomeia
  `Aceito` → `Em andamento` e `Recebido` → `Doado` (os pedidos acompanham) e
  cria os status que faltam. É idempotente: nos bancos já recriados não muda
  nada.

## Mapeamento para o documento do TCC

| Documento do TCC     | Schema                                    |
| -------------------- | ----------------------------------------- |
| Papel                | `Role`                                    |
| Usuario              | `User` (+ `Account`, onde fica a senha)   |
| Estabelecimento      | `Establishment`                           |
| EntidadeBeneficiaria | `BeneficiaryEntity`                       |
| Endereco             | `Address`                                 |
| Alimento             | `Food`                                    |
| Categoria            | `Category`                                |
| Pedido               | `Order`                                   |
| MotivoCancelamento   | `CancellationReason`                      |
| StatusAlimento       | `FoodStatus`                              |
| StatusPedido         | `OrderStatus`                             |
| ItemCatalogo         | `FoodCatalogItem`                         |
| UnidadeMedida        | `MeasurementUnit`                         |
| TermoProibido        | `ProhibitedTerm`                          |
| Sugestao             | `Suggestion`                              |
| LembretePedido       | `OrderReminder`                           |
| RegistroAuditoria    | `AuditLog`                                |
| RegistroAcesso       | `AccessLog`                               |
| CodigoVerificacao    | não existe; `verification` do better-auth |
