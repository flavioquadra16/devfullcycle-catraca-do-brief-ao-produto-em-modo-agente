# Catraca

Venda de ingressos para shows em bar, workshops e meetups. O comportamento obrigatório está no brief (regras R01 a R13), rastreado no PRD.

## Como rodar

Pré-requisitos: Docker, Git e Node.js 22 ou superior (o Node entra nos gates; o produto sobe no container).

```bash
./scripts/up.sh
./scripts/gates.sh
./scripts/down.sh
```

`up` constrói a imagem, sobe o container e espera `GET /health`. A seed roda de novo a cada subida, sem erro se os usuários já existem. `down` executa `docker compose down --remove-orphans`: a porta 3000 deixa de responder e o container do projeto some de `docker ps`.

Não é preciso chave de pagamento. O gateway é simulado.

## Endereços

- Produto (`$WEB`): http://localhost:3000
- API de parceiros (`$API`): http://localhost:3000

As rotas de parceiro ficam no mesmo processo, sob `/api/partner`.

## Credenciais

| Quem | E-mail | Senha |
| --- | --- | --- |
| Organizador A | ana.organizadora@catraca.local | senha-organizador-a |
| Organizador B | bruno.organizador@catraca.local | senha-organizador-b |
| Participante da seed | participante@catraca.local | senha-participante |

Chave de parceiro (`$KEY`), enviada no cabeçalho `X-Api-Key`:

```text
catraca-partner-dev-key
```

## Mapa dos artefatos

- PRD: [docs/prd.md](docs/prd.md)
- Estado do projeto: [docs/state.json](docs/state.json)
- Instruções dos agentes: [AGENTS.md](AGENTS.md). [CLAUDE.md](CLAUDE.md) aponta para ele.
- F01 Identidade: [features/F01-identidade](features/F01-identidade) (spec, plano, contrato, relatórios)
- F02 Eventos: [features/F02-eventos](features/F02-eventos)
- F03 Compra e lotação: [features/F03-compra](features/F03-compra)
- F04 Gateway: [features/F04-gateway](features/F04-gateway)
- F05 API de parceiros: [features/F05-parceiros](features/F05-parceiros)
- F06 Check-in: [features/F06-checkin](features/F06-checkin)
- F07 Cancelamento: [features/F07-cancelamento](features/F07-cancelamento)
- F08 Painel: [features/F08-painel](features/F08-painel)

PRs da wave paralela (F05, F06, F07 e F08), abertos ao mesmo tempo e já mergeados:

- [F05 API de parceiros](https://github.com/flavioquadra16/devfullcycle-catraca-do-brief-ao-produto-em-modo-agente/pull/1)
- [F06 Check-in](https://github.com/flavioquadra16/devfullcycle-catraca-do-brief-ao-produto-em-modo-agente/pull/2)
- [F07 Cancelamento](https://github.com/flavioquadra16/devfullcycle-catraca-do-brief-ao-produto-em-modo-agente/pull/3)
- [F08 Painel](https://github.com/flavioquadra16/devfullcycle-catraca-do-brief-ao-produto-em-modo-agente/pull/4)

## Decisões

- **Stack.** Node.js 22 e Express num único processo, HTML renderizado no servidor, SQLite pelo `node:sqlite`. Um comando de Docker sobe tudo, e a máquina do avaliador não precisa de outro runtime. SQLite no mesmo processo evita um banco à parte e permite a transação imediata da lotação.
- **R07.** `purchaseTicket` conta pendentes e confirmados e insere o ingresso na mesma transação `BEGIN IMMEDIATE`, sem `await` entre a conta e o INSERT. Como o Node atende um pedido de cada vez até o handler síncrono terminar, trinta compras paralelas são serializadas em cima do mesmo bloqueio. Quem passa da lotação recebe 409 `sold_out` e não cria ingresso. O teste de gates repete a rajada em dois eventos novos.
- **Gateway.** O cartão não fica gravado. A compra guarda se será aprovada e o instante `gateway_due_at`. Um timer aplica a mudança só se o ingresso continua `pending` e o evento não foi cancelado. No modo padrão os atrasos são os do brief (2–5 s ou 30–40 s). `GATEWAY_FAST=1` existe só para o teste automatizado e não entra no `docker-compose.yml`.
- **Avaliação.** Os relatórios em `features/*/reports` foram produzidos numa passagem posterior à implementação, contra `npm test`, registrando a saída. Eles não substituem o fluxo do avaliador nos passos 1 a 17.

## Regras de entrega

Um projeto por repositório. Quando os PRs da wave 5 forem abertos no GitHub, devem permanecer visíveis depois do merge; as branches podem ser apagadas.
