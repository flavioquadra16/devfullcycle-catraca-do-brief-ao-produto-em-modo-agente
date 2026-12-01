# F07 — Cancelamento

## Decisões

- Só evento `published` cancela. A mesma transação marca o evento `cancelled`, confirmados como `refunded` e pendentes como `cancelled`.
- Isso termina bem abaixo do limite de 10 segundos.
- O worker do gateway relê o status e não altera ingresso que já saiu de `pending`, nem evento cancelado.
- Edição e nova publicação ficam bloqueadas. O evento some da vitrine e do GET de parceiros. Compra nova responde 404 `event_not_available`.

## Plano

1. `cancelEvent` transacional.
2. Esconder o formulário de edição quando cancelado.
3. Teste com cartão 0003 ainda pendente e cartão 0001 já confirmado.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F07-I1 | Depois do cancelamento o evento sai da vitrine e da API, a compra responde 404 e a edição responde 409 | CA-F07-1 |
| F07-I2 | Confirmado vira `refunded` e pendente vira `cancelled` na hora | CA-F07-2 |
| F07-I3 | O pendente do cartão lento continua `cancelled` depois do prazo do gateway | CA-F07-X1 |
