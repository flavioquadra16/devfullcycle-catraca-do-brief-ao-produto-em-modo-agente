# F05 — API de parceiros

## Decisões

- Prefixo `/api/partner`. Cabeçalho `X-Api-Key` comparado em tempo constante com `PARTNER_API_KEY` (padrão `catraca-partner-dev-key`).
- A autenticação roda antes do parser de JSON, para ausência de chave responder 401 mesmo com corpo ruim.
- A compra do parceiro chama o mesmo `purchaseTicket` da vitrine, com `user_id` nulo e `channel = partner`.
- IDs no formato `evt_` + 8 hex e `tkt_` + 8 hex.

## Plano

1. Middleware da chave.
2. GET de eventos à venda.
3. POST de compra com a ordem de erros do contrato.
4. GET de ingresso de qualquer canal.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F05-I1 | GET lista publicado com `id`, `name`, `startsAt`, `priceCents`, `availableSeats` | CA-F05-1 |
| F05-I2 | POST válido responde 202 e o corpo combinado | CA-F05-2 |
| F05-I3 | 422, 404 e 409 na ordem do brief; ticket ausente 404 | CA-F05-3 |
| F05-I4 | Três rotas sem chave e com chave errada → 401 `unauthorized` | CA-F05-4 |
| F05-I5 | Ingresso da API entra em lotação, painel, check-in e cancelamento | CA-F05-X1 |
