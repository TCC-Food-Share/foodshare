# Infraestrutura

## Regra geral

Toda solução de infraestrutura deve rodar em Docker + Coolify self-hosted, na
VPS Oracle Cloud (ARM64). Não proponha serviços gerenciados de terceiros
(banco, storage, hosting, fila) como alternativa "mais simples": essa
decisão já foi tomada. As exceções aprovadas são o **Resend** (e-mail) e o
**WhatsApp** (via n8n self-hosted).

## Ambientes

| Ambiente                | Onde                                      | Branch              | Domínios                                                                            |
| ----------------------- | ----------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| Local (cada dev)        | PostgreSQL e MinIO via Docker             | qualquer            | `localhost:5173` (front), `localhost:3000` (API)                                    |
| Staging (compartilhado) | VPS Oracle + Coolify                      | `develop`           | `app.staging.foodshare.com.br`, `api.staging.foodshare.com.br`                      |
| Produção                | VPS Oracle + Coolify (ambiente já criado) | `main`              | `app.foodshare.com.br`, `api.foodshare.com.br`. A ativação é a última fase do plano |
| Landing page            | Coolify, deploy separado (Astro)          | repo `landing-page` | `foodshare.com.br`. Fora deste repositório                                          |

- Deploy automático por push. O `prisma migrate deploy` roda como comando de
  pré-deploy, e o seed roda depois dele (é idempotente).
- Nixpacks fixado em Node 22.13.1, que traz o **npm 10.9.2**. O `package-lock.json`
  precisa passar no `npm ci` dessa versão (ver "Dependências e package-lock").
- O monitoramento é feito pelo Gatus (API, App e Landing Page), com alertas por
  e-mail (Resend) e WhatsApp (n8n). Endpoint novo que precise de
  monitoramento: avisar, para ser incluído no Gatus.

## Frontend ↔ API (origens)

O front e a API ficam em subdomínios distintos do mesmo site
(`foodshare.com.br`). CORS e cookie entre subdomínios já estão no código
(change `deploy-cross-origin`).

- `TRUSTED_ORIGINS` (lista separada por vírgula) alimenta o originCheck do
  better-auth **e** o CORS do NestJS.
- `COOKIE_DOMAIN` (com ponto inicial) faz o cookie de sessão valer nos dois
  subdomínios. Vazio = cookie só do host (dev).
- O cookie vai com `secure` quando `BETTER_AUTH_URL` é `https://`, então
  staging e produção **precisam** servir HTTPS.
- Em dev, o proxy do Vite (`server.proxy`) deixa front e API na mesma
  origem; nada disso entra em jogo.

## Armazenamento de imagens (MinIO)

- A API S3 do MinIO (porta 9000) não tem domínio público. No staging, o
  Service Stack do Coolify 4.1.2 não gera as labels do Traefik para ela. O
  backend acessa o MinIO **só pela rede interna do Docker**, pelo nome do
  container com o uuid da stack (`MINIO_ENDPOINT=http://minio-<uuid>:9000`,
  com protocolo e porta). O nome aparece no Terminal da stack no Coolify.
- **Nunca usar `http://minio:9000`.** `minio` é o nome do serviço em toda
  stack de MinIO, e na rede compartilhada do Coolify o Docker distribui as
  conexões entre todos eles. Já aconteceu: o staging gravou imagens no MinIO
  de produção. Para conferir, no terminal da API,
  `node -e "require('dns').lookup(new URL(process.env.MINIO_ENDPOINT).hostname,{all:true},(e,a)=>console.log(e||a))"`
  tem que devolver um único IPv4.
- Cada ambiente tem o seu MinIO e a sua chave de acesso. A chave de um
  ambiente não existe no MinIO do outro, para que um endereço errado vire
  erro de acesso, e não gravação no lugar errado.
- Só o **Console** do MinIO (interface web, porta 9001) tem domínio público
  no staging: `minio.staging.foodshare.com.br`. Ele serve para criar bucket e
  chaves de acesso, não como `MINIO_ENDPOINT`: qualquer caminho nele devolve
  a página do console. O login fica exposto na internet, então o usuário
  raiz precisa de senha forte.
- Cliente: `@aws-sdk/client-s3` com `forcePathStyle: true` (API compatível
  com S3). Assim, trocar de storage S3 no futuro é só configuração.
- **Upload junto do recurso:** não existe rota de upload separada. O
  cadastro ou a edição que tem imagem recebe `multipart/form-data`, com o
  arquivo no campo `image` e os demais dados como campos de texto (objetos
  aninhados com colchetes: `address[street]`). O decorator `@ImageUpload()`
  (`files/`) aplica o limite de 5 MB e o `ImageFilePipe` confere o tipo real
  do arquivo pelos primeiros bytes (JPEG, PNG ou WebP), não pela extensão
  (RN41). Erros: `400` com `code` `IMAGE_REQUIRED`, `IMAGE_TOO_LARGE` ou
  `IMAGE_INVALID_TYPE`.
- O backend só grava no MinIO depois de validar os dados, gera a chave
  (`users/<uuid>.<ext>`; a pasta `foods` entra com o cadastro de alimento) e
  apaga o arquivo se a operação falhar depois. Na troca, a imagem anterior é
  apagada depois do commit.
- **Leitura:** `GET /files/:folder/:name` no backend, que busca o objeto e
  devolve o arquivo com `Content-Type` e
  `Cache-Control: private, max-age=31536000, immutable` (a chave nunca é
  reaproveitada, então o arquivo de uma chave nunca muda). A rota exige
  sessão, como todo o sistema. As respostas da API montam a URL a partir do
  `BETTER_AUTH_URL`.
- O banco guarda só a chave (`docs/MODELO-DE-DADOS.md`, "Imagens").
- Um único bucket por ambiente, privado. O backend cria o bucket na subida
  se ele não existir; com o MinIO fora do ar, só registra erro e a API sobe
  mesmo assim.
- **Limpar o bucket:** `npm run storage:clear` (em `backend/`) apaga todos os
  objetos do `MINIO_BUCKET` configurado. Pede para digitar o nome do bucket
  como confirmação; `-- --force` pula a pergunta. Usar junto do
  `prisma migrate reset`, senão sobram arquivos sem dono no bucket e chaves
  quebradas no banco.

## E-mail (Resend)

- O domínio `foodshare.com.br` já está verificado no Resend.
- **Dois usos:** o código de recuperação de senha (RF08) e o código de
  confirmação de e-mail do cadastro (RF75). O plano gratuito tem limite
  baixo, então nenhum outro e-mail sai do sistema (RN45). Cada cadastro gasta
  um e-mail.
- Remetente: `EMAIL_FROM` guarda **só o endereço**
  (`nao-responda@foodshare.com.br`); o nome "Food Share" vem do código.
- O envio é disparado sem `await` dentro do `sendVerificationOTP` do
  better-auth (`backend/src/mail/verification-code.ts`). Falha de envio gera
  log de erro, sem o código.
- O HTML segue a identidade do app (azul `#1d4ed8`, cabeçalho em gradiente,
  logo e "Food Share"). O logo vai embutido no próprio e-mail, como anexo
  inline (CID) do Resend: um PNG de 88×88 em base64 em
  `backend/src/mail/email-logo.ts`. Não depende de `FRONTEND_URL` nem de deploy
  do frontend.
- Para conferir visual e entrega, o administrador usa
  `POST /admin/jobs/emails/test` com `{ "email": "..." }`. Envia o e-mail de
  confirmação com o mesmo modelo e remetente, código fictício fixo (`482915`),
  para qualquer endereço, cadastrado ou não. Gasta um e-mail da cota e fica na
  auditoria como `job.test_email`.
- **Dev sem `RESEND_API_KEY`:** fora de produção, o código aparece no log do
  backend (`warn`) e nada é enviado. Em produção sem chave, só log de erro.
- **IP atrás do Traefik:** o limite de 1 pedido de código a cada 10 minutos
  é por IP, e o better-auth só aceita `x-forwarded-for` com um único IP. Sem
  IP, todo mundo cai num balde só. Depois de cada mudança de proxy, conferir
  que o log do backend **não** mostra "Rate limiting could not determine a
  client IP"; se mostrar, configurar `advanced.ipAddress.ipAddressHeaders` ou
  `trustedProxies` em `auth.instance.ts`.
- O mesmo Resend já é usado como SMTP dos alertas do Gatus. Isso consome a
  mesma cota.

## WhatsApp (n8n)

- O backend **não** fala com nenhum provedor de WhatsApp. Ele chama um
  webhook do n8n self-hosted, e o fluxo no n8n envia a mensagem (RNF17).
- Chamada: `POST N8N_WEBHOOK_URL` com header
  `X-Webhook-Secret: N8N_WEBHOOK_SECRET` (o fluxo no n8n recusa sem ele) e
  corpo:

  ```json
  {
    "kind": "ENTITY_DAY_3",
    "phone": "5518999999999",
    "institutionName": "Lar Esperança",
    "counterpartName": "Padaria Pão Bom",
    "foodName": "Arroz",
    "quantity": "2,5",
    "unit": "kg",
    "orderId": 123,
    "orderUrl": "https://app.foodshare.com.br/pedidos/123"
  }
  ```

  O texto da mensagem fica no n8n, não no backend. `institutionName` é o nome
  público (RN36) de quem recebe a mensagem e `counterpartName` o da outra
  instituição do pedido (DT70). `quantity` vai no formato brasileiro, sem zeros
  à direita e sem separador de milhar; `unit` é a sigla da unidade.

- O telefone vai em formato internacional, só dígitos (`55` + DDD + número),
  pelo `toWhatsappNumber` (`backend/src/whatsapp/`). É a mesma regra do link
  `wa.me` (RF09), que o frontend monta em `lib/whatsapp.ts`; as duas precisam
  continuar iguais. Celular institucional de 10 dígitos (fixo) não recebe
  lembrete (DT68).
- Timeout curto (5 s) e nenhuma nova tentativa na mesma execução. Se a
  chamada falhar, a tarefa do dia seguinte tenta de novo, enquanto o pedido
  estiver na janela do lembrete (DT67), porque o lembrete só é gravado em
  `order_reminder` depois de sucesso (RN42).
- **`N8N_WEBHOOK_URL` vazio = lembretes desligados.** É o estado padrão até
  existir o número dedicado (pendência P01 em `docs/REQUISITOS.md`). Com a URL
  preenchida e `N8N_WEBHOOK_SECRET` ou `FRONTEND_URL` vazio, os lembretes
  também ficam desligados, com log de erro de configuração.
- Para testar sem número, usar um fluxo de teste no n8n que só registra o
  payload.
- Para conferir texto e entrega num celular real, o administrador usa
  `POST /admin/jobs/reminders/test` com `{ "kind": "...", "phone": "(18) 99999-9999" }`.
  Passa pela mesma lógica dos lembretes automáticos (configuração, conversão
  do celular e corpo do webhook), com dados fixos de exemplo, `orderId: 0`,
  link para `/pedidos` e nada gravado em `order_reminder`. Fica na auditoria
  como `job.test_reminder`.

### Textos das mensagens

Padrão: abre com `💙 *Food Share*`, cumprimenta pelo nome, resume o pedido
em negrito, diz a ação com um emoji (✅ confirmar, 👉 responder, ⏳ prazo,
📲 falar com a outra parte), traz o link sozinho na linha e fecha com
agradecimento e a assinatura em itálico. Negrito e itálico são os do
WhatsApp (`*texto*`, `_texto_`). No n8n, cada `kind` usa o texto abaixo.

`ESTABLISHMENT_DAY_5`

```text
💙 *Food Share*

Olá, *{{ $json.body.institutionName }}*!

*{{ $json.body.counterpartName }}* pediu *{{ $json.body.quantity }} {{ $json.body.unit }} de {{ $json.body.foodName }}* há 5 dias e ainda aguarda sua resposta.

⏳ Faltam *2 dias* para o pedido expirar. Sem resposta até lá, ele é cancelado automaticamente.

👉 Responda ao pedido:
{{ $json.body.orderUrl }}

Obrigado por ajudar a combater o desperdício de alimentos! 💙

_Mensagem automática do Food Share._
```

`ENTITY_DAY_3`

```text
💙 *Food Share*

Olá, *{{ $json.body.institutionName }}*!

Você já retirou a doação de *{{ $json.body.quantity }} {{ $json.body.unit }} de {{ $json.body.foodName }}* de *{{ $json.body.counterpartName }}*?

✅ Se já retirou, confirme o recebimento para concluir o pedido:
{{ $json.body.orderUrl }}

📲 Ainda não? Combine a retirada com o estabelecimento pelo WhatsApp, direto na página do pedido.

Obrigado por levar alimento a quem precisa! 💙

_Mensagem automática do Food Share._
```

`ENTITY_DAY_7`

```text
💙 *Food Share*

Olá, *{{ $json.body.institutionName }}*!

Seu pedido de *{{ $json.body.quantity }} {{ $json.body.unit }} de {{ $json.body.foodName }}* com *{{ $json.body.counterpartName }}* está em andamento há *7 dias* e o recebimento ainda não foi confirmado.

✅ Se já recebeu, confirme agora:
{{ $json.body.orderUrl }}

📲 Ainda não? Fale com o estabelecimento pelo WhatsApp, direto na página do pedido.

Obrigado por fazer parte dessa rede! 💙

_Mensagem automática do Food Share._
```

## Tarefas agendadas

- `@nestjs/schedule` 6.x (a 12 é só ESM e não roda no Nest 11 em CommonJS),
  com `ScheduleModule.forRoot()` uma única vez no `AppModule`; as tarefas
  ficam no módulo `jobs/`.
- **De hora em hora:** limpeza das contas não confirmadas há mais de 24
  horas (RN48), tarefa `unverified-accounts-cleanup`.
- **Uma tarefa diária às 08:00 (`America/Sao_Paulo`)**, `daily-jobs`: uma
  entrada única que roda as etapas em ordem, cada uma isolada (a falha de uma
  vai para o log e não impede a seguinte). Etapas:
  1. Expiração de pedidos `Pendente` (RF72), tarefa `order-expiration`.
  2. Lembrete do estabelecimento, 5º dia (RF74), tarefa
     `establishment-reminders`.
  3. Lembretes da entidade, 3º e 7º dia (RF73), tarefa `entity-reminders`.

  Os dias são contados em dias corridos no fuso de Brasília a partir de
  `orderDate` (pendentes) ou `acceptedAt` (em andamento) (DT65, DT67). Cada
  lembrete vale do seu dia até a véspera do marco seguinte (estabelecimento
  do 5º ao 6º; entidade do 3º ao 6º e do 7º ao 13º). Às 08:00 a mensagem chega
  em horário comercial.

- As tarefas são idempotentes e assumem **uma única instância** do backend
  por ambiente (é o caso hoje). Se um dia houver réplicas, a tarefa precisa
  de trava (ex.: advisory lock do Postgres) antes de escalar.
- Para testar sem esperar o horário, as tarefas também ficam acessíveis por
  uma rota de administrador: `POST /admin/jobs/:name/run`. Cada etapa é
  disparada pelo seu nome (`unverified-accounts-cleanup`,
  `order-expiration`, `establishment-reminders`, `entity-reminders`); a
  `daily-jobs` não tem rota própria. Nas tarefas de lembrete, o número
  afetado é o de lembretes enviados.

## Dados de demonstração

Com `SEED_DEMO=true`, o seed padrão também popula o banco com dados
fictícios para apresentações: 2 administradores, 12 estabelecimentos e 15
entidades da região de Birigui, cerca de 90 alimentos e 140 pedidos em todos
os status, sugestões, auditoria e log de acesso dos últimos meses, com as
imagens enviadas ao MinIO.

- Como o seed roda depois de todo deploy, basta ligar `SEED_DEMO` e definir
  `SEED_DEMO_PASSWORD` (senha de todas as contas de demonstração) no ambiente
  do Coolify. O próximo deploy cria os dados.
- Se já existir conta `@demo.foodshare.test`, o seed pula essa parte, então os
  deploys seguintes não duplicam nada. Sem `SEED_DEMO_PASSWORD`, também pula,
  com um aviso.
- Os e-mails usam o domínio `demo.foodshare.test`, que não recebe mensagem.
  Os pedidos em aberto criados pelo seed já saem com os lembretes marcados
  como enviados, então o n8n nunca dispara para os celulares fictícios.
  Pedido novo feito depois, numa conta de demonstração, segue as regras
  normais de lembrete.
- **Antes de abrir a produção ao público:** desligar `SEED_DEMO`, recriar o
  banco (`npx prisma migrate reset`, que roda o seed de novo) e apagar as
  imagens com `npm run storage:clear`.

## Variáveis de ambiente

### Backend

| Variável                                                       | Dev                                           | Staging / Produção                                                                                               | Uso                             |
| -------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `DATABASE_URL`                                                 | Postgres local                                | Postgres do Coolify                                                                                              | Prisma                          |
| `BETTER_AUTH_URL`                                              | `http://localhost:3000`                       | `https://api.staging.foodshare.com.br` / `https://api.foodshare.com.br`                                          | better-auth                     |
| `JWT_SECRET`                                                   | qualquer                                      | segredo forte, diferente por ambiente                                                                            | better-auth                     |
| `TRUSTED_ORIGINS`                                              | `http://localhost:5173`                       | `https://app.staging.foodshare.com.br` / `https://app.foodshare.com.br`                                          | originCheck + CORS              |
| `COOKIE_DOMAIN`                                                | _(vazio)_                                     | `.staging.foodshare.com.br` / `.foodshare.com.br`                                                                | cookie entre subdomínios        |
| `FRONTEND_URL`                                                 | `http://localhost:5173`                       | URL do app no ambiente                                                                                           | links nas mensagens de WhatsApp |
| `MINIO_ENDPOINT`                                               | `http://localhost:9000`                       | URL interna da API S3 na rede Docker, com protocolo e porta, pelo nome do container (`http://minio-<uuid>:9000`) | upload/leitura                  |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY`                        | do container local                            | do recurso no Coolify, diferente por ambiente                                                                    | upload/leitura                  |
| `MINIO_BUCKET`                                                 | `foodshare-dev`                               | `foodshare-staging` / `foodshare`                                                                                | upload/leitura                  |
| `RESEND_API_KEY`                                               | vazia (código no log) ou chave do Resend      | chave do Resend                                                                                                  | e-mail                          |
| `EMAIL_FROM`                                                   | `nao-responda@foodshare.com.br`               | idem                                                                                                             | e-mail                          |
| `N8N_WEBHOOK_URL`                                              | _(vazio ou fluxo de teste)_                   | _(vazio até P01)_                                                                                                | lembretes                       |
| `N8N_WEBHOOK_SECRET`                                           | qualquer                                      | segredo forte                                                                                                    | lembretes                       |
| `SEED_ADMIN_NAME` / `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | dev                                           | definidos no Coolify                                                                                             | primeiro administrador (seed)   |
| `SEED_DEMO` / `SEED_DEMO_PASSWORD`                             | `false`, ou `true` com senha de 8+ caracteres | `true` só na produção, durante a fase de demonstração                                                            | dados de demonstração (seed)    |

Toda variável nova entra no `backend/.env.example`, com comentário curto
dizendo para que serve. Nenhum segredo vai para o repositório.

O seed carrega a instância do better-auth para criar o primeiro
administrador, então precisa de `DATABASE_URL`, `JWT_SECRET` e
`BETTER_AUTH_URL` no ambiente onde roda, além das `SEED_ADMIN_*`. Sem as
`SEED_ADMIN_*`, ele só pula esse passo com um aviso.

### Frontend

| Variável       | Dev                    | Staging / Produção                                                      |
| -------------- | ---------------------- | ----------------------------------------------------------------------- |
| `VITE_API_URL` | `/api` (proxy do Vite) | `https://api.staging.foodshare.com.br` / `https://api.foodshare.com.br` |

## Frontend: detalhe de build

O frontend usa `vite@^7` com `@vitejs/plugin-react@^5`. As versões novas
(`vite@^8` / `@vitejs/plugin-react@^6`) têm um bug no binário nativo do
Rolldown no build ARM64 da VPS. **Não atualize essas duas dependências** sem
antes validar o build ARM64 no Coolify.

O mesmo cuidado vale para qualquer dependência nova com binário nativo:
confirme que ela tem build para `linux-arm64` antes de adicionar.

## Dependências e package-lock

O build do Coolify roda `npm ci` com o **npm 10.9.2** (Node 22.13.1 do Nixpacks).
Uma máquina local com npm 11 pode gerar um `package-lock.json` que o npm 10
recusa: ao instalar um pacote, o npm 11 tira do lock dependências opcionais
(ex.: `@emnapi/core` e `@emnapi/runtime`, peers do `@napi-rs/wasm-runtime`), e o
deploy falha com `Missing: <pacote> from lock file`. Lint, testes e build locais
passam, então o erro só aparece no deploy.

Depois de qualquer `npm install`, `npm uninstall` ou atualização de dependência,
em `backend/` ou `frontend/`, antes do commit:

```bash
npx -y npm@10.9.2 install --package-lock-only   # regera o lock como o deploy espera
npx -y npm@10.9.2 ci --dry-run                  # deve terminar sem "Missing" nem EUSAGE
```

Se a versão de Node do Nixpacks mudar, atualizar a versão do npm nestes comandos.
