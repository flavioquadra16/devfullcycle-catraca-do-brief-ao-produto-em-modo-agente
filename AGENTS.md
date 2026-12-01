# AGENTS.md

Porta de entrada dos agentes da Catraca. Leia este arquivo antes de alterar o produto.

## Comandos

Subir, a partir de um clone limpo (Docker em execução):

```bash
./scripts/up.sh
```

Derrubar o que a subida iniciou:

```bash
./scripts/down.sh
```

Gates, com os testes automatizados:

```bash
./scripts/gates.sh
```

No Windows, sem bash, os gates também são `npm test`. A subida oficial continua sendo o Docker.

## Regras do projeto

- O modo padrão não define `GATEWAY_FAST` e não usa chave de pagamento real. O gateway simulado segue o final do cartão de 16 dígitos.
- A lotação é decidida dentro de `BEGIN IMMEDIATE`, sem espera no meio da transação. Pendente ocupa vaga; recusado libera; cancelado expõe zero.
- Cancelar é irreversível e acontece na mesma transação que estorna confirmados e cancela pendentes. O worker ignora resposta tardia.
- Organizador só enxerga os próprios eventos. Participante e visitante não entram na área.
- Não adicionar deploy, e-mail, gateway real, mapa de assentos nem compra de vários ingressos.

## Mapa dos artefatos

- PRD: `docs/prd.md`
- Estado: `docs/state.json`
- Features: `features/F01-identidade` até `features/F08-painel`, cada uma com `spec.md`, `plan.md`, `contract.md` e `reports/`
- Produto: `src/`
- Testes dos gates: `tests/gates.test.js`
- Ambiente: `Dockerfile`, `docker-compose.yml`, `scripts/`
