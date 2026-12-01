# PRD — Catraca

MVP de venda de ingressos para eventos pequenos. As regras R01–R13 vêm do brief da fundadora. A stack e a divisão em features são decisão deste projeto.

## Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- Qualidade visual e app mobile.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Conversão de fuso além de gravar o instante com offset `-03:00`.

## Features

| ID | Feature | Provê | Consome |
| --- | --- | --- | --- |
| F01 | Identidade e sessão | Conta de participante, login, logout, sessão, papéis | — |
| F02 | Eventos | Evento em rascunho, publicação, edição com data futura, lotação e preço | Sessão de organizador (F01) |
| F03 | Compra e lotação | Ingresso pendente, código único, vagas ocupadas, recusa `sold_out` sob concorrência | Evento publicado, lotação e preço (F02); comprador web (F01) |
| F04 | Gateway simulado | Transição pendente → confirmado ou recusado, no prazo do final do cartão | Ingresso pendente e a vaga que ele ocupa (F03) |
| F05 | API de parceiros | Contrato fixo `/api/partner/*` com chave | Evento à venda (F02), compra (F03), status (F04) |
| F06 | Check-in | Mensagens de R10, na ordem, e a marca `checkedIn` | Ingresso e status (F03, F04), evento (F02), cancelamento (F07) |
| F07 | Cancelamento | Evento irreversivelmente cancelado; confirmados estornados; pendentes cancelados; gateway tardio ignorado | Evento publicado (F02), ingressos (F03, F04) |
| F08 | Painel | Contagens e receita da página de gestão | Ingressos e preço da compra (F03, F04), check-in (F06), estorno (F07) |

## Grafo

```text
F01 → F02 → F03 → F04 → F05
                  F04 → F06
                  F04 → F07 → F06
                  F03 → F08
                  F06 → F08
                  F07 → F08
```

## Waves

1. F01
2. F02
3. F03
4. F04
5. **F05, F06, F07 e F08 em paralelo** (todas dependem do ingresso e do gateway já estarem na main; F06 também lê o estado produzido por F07)

## Critérios por feature

### F01

- CA-F01-1. O participante cria a conta com nome, e-mail e senha, entra e sai.
- CA-F01-2. (R13) Participante e visitante recebem recusa na área do organizador, sem dados de evento.

### F02

- CA-F02-1. (R01) Evento guarda nome, início, local, lotação inteira ≥ 1 e preço > 0. Início no passado é rejeitado na criação e na edição.
- CA-F02-2. (R02) O evento nasce rascunho. Só publicado e não cancelado entra na vitrine.
- CA-F02-3. (R03) Lotação menor que as vagas ocupadas é rejeitada; aumentar é aceito. O preço novo vale só para compras posteriores.
- CA-F02-4. (R04) Cada evento tem uma página de gestão em URL própria para editar, publicar, cancelar, fazer check-in e ver o painel.
- CA-F02-X1. (cross F01→F02, R13) A página de gestão só abre para o organizador dono da sessão de F01.

### F03

- CA-F03-1. (R06) A compra é de um ingresso, nasce pendente, ocupa vaga e responde sem esperar o gateway.
- CA-F03-2. (R05) Vagas ocupadas = pendentes + confirmados. Disponíveis = lotação − ocupadas. Evento cancelado: zero.
- CA-F03-3. (R07) Sem vaga, a vitrine mostra exatamente `Ingressos esgotados` e nenhuma compra nova é criada. Trinta compras simultâneas em lotação 5 produzem 5 aceitas e 25 recusas.
- CA-F03-4. (R09) Cada ingresso tem código único, visível em Meus ingressos junto do evento e do status.
- CA-F03-X1. (cross F02→F03, R02) Compra de rascunho não cria ingresso.

### F04

- CA-F04-1. (R08) Final 0001 confirma entre 2 e 5 segundos; final 0002 recusa nesse mesmo intervalo e libera a vaga.
- CA-F04-2. Finais 0003 e 0004 esperam entre 30 e 40 segundos; qualquer outro final recusa entre 2 e 5 segundos. Cartão que não tem 16 dígitos não cria ingresso.
- CA-F04-X1. (cross F03→F04, R05, R08) O ingresso que F03 deixou pendente muda de status só quando o prazo do gateway vence, e a vaga some ou volta conforme esse status.

### F05

- CA-F05-1. `GET /api/partner/events` lista só eventos publicados e não cancelados, com `availableSeats` de R05.
- CA-F05-2. `POST /api/partner/events/{id}/purchases` responde 202 com `ticketId`, `code` e `status: pending`.
- CA-F05-3. Erros, nesta ordem depois da chave: 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out`. Ingresso inexistente: 404 `ticket_not_found`.
- CA-F05-4. Sem chave ou com chave inválida, as três rotas respondem 401 `unauthorized`.
- CA-F05-X1. (cross F03/F04→F05) Compra da API ocupa lotação, aparece no check-in, no painel e no cancelamento como a da vitrine, sem conta de participante.

### F06

- CA-F06-1. (R10) A primeira situação verdadeira define a mensagem: código inválido ou de outro evento; evento cancelado; ingresso não confirmado; já utilizado; senão `Entrada liberada`.
- CA-F06-X1. (cross F04→F06) Check-in de ingresso confirmado por F04 marca `checkedIn` e a repetição diz `Ingresso já utilizado`.
- CA-F06-X2. (cross F07→F06, R10) Depois do cancelamento de F07, o código de um ingresso que estava confirmado resulta em `Evento cancelado`.

### F07

- CA-F07-1. (R11) Cancelar um publicado é irreversível: sai da vitrine e da API, não vende, não edita e não republica.
- CA-F07-2. (R11) Em até 10 segundos, confirmados ficam `refunded` e pendentes ficam `cancelled`. Resposta tardia do gateway não muda esses status.
- CA-F07-X1. (cross F04→F07) Um ingresso ainda pendente pelo cartão lento (F04) vira `cancelled` no cancelamento e segue `cancelled` depois do prazo do gateway.

### F08

- CA-F08-1. (R12) O painel mostra confirmados (inclusive quem já fez check-in), pendentes, check-ins, vagas (R05), receita pelo preço de cada compra e estornados.
- CA-F08-X1. (cross F02/F03→F08, R03, R12) Depois de uma compra a R$ 100,00 e outra a R$ 150,00, a receita soma os dois preços, não o preço atual do evento.
- CA-F08-X2. (cross F07→F08) Depois do estorno, confirmados e receita dessa compra zeram e estornados sobe.

## Rastreio das regras

| Regra | Critérios |
| --- | --- |
| R01 | CA-F02-1 |
| R02 | CA-F02-2, CA-F03-X1 |
| R03 | CA-F02-3, CA-F08-X1 |
| R04 | CA-F02-4 |
| R05 | CA-F03-2, CA-F04-X1, CA-F08-1 |
| R06 | CA-F03-1 |
| R07 | CA-F03-3 |
| R08 | CA-F04-1, CA-F04-X1 |
| R09 | CA-F03-4 |
| R10 | CA-F06-1, CA-F06-X2 |
| R11 | CA-F07-1, CA-F07-2, CA-F07-X1 |
| R12 | CA-F08-1, CA-F08-X1, CA-F08-X2 |
| R13 | CA-F01-2, CA-F02-X1 |
