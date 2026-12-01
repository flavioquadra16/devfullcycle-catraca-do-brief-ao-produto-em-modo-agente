# Contrato F05

| Item | Como verificar | Critério do PRD |
| --- | --- | --- |
| F05-I1 | `curl` GET `/api/partner/events` | CA-F05-1 |
| F05-I2 | POST de compra → 202 `pending` | CA-F05-2 |
| F05-I3 | Corpo inválido 422, rascunho ou cancelado 404, sem vaga 409, id inexistente de ingresso 404 | CA-F05-3 |
| F05-I4 | Sem cabeçalho e com chave errada nas três rotas | CA-F05-4 |
| F05-I5 | O `ticketId` da API aparece nas contas do painel e nas regras de check-in e cancelamento | CA-F05-X1 |
