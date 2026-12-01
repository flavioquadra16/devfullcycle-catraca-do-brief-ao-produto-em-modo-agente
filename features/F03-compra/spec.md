# F03 — Compra e lotação

## Decisões

- Uma compra, um ingresso. Status inicial `pending`. `price_cents` copiado do evento na hora.
- Código de 8 caracteres, alfabeto sem caracteres ambíguos.
- A checagem de vaga e o INSERT acontecem na mesma transação `BEGIN IMMEDIATE`, sem `await` no meio. O processo é single-thread: o event loop só atende outra compra depois do COMMIT. Assim 30 requisições paralelas não passam da lotação.
- Sem vaga: nenhum registro é criado. A vitrine mostra `Ingressos esgotados`.

## Plano

1. Tabela `tickets`.
2. `purchaseTicket` transacional.
3. Formulário na vitrine para participante.
4. Meus ingressos com evento, rótulo de status e código.
5. Teste de 30 compras em lotação 5, duas vezes.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F03-I1 | A compra web redireciona e Meus ingressos mostra pendente antes do gateway | CA-F03-1, CA-F03-4 |
| F03-I2 | Enquanto pendente, `availableSeats` cai; cancelado fica com zero na F07 | CA-F03-2 |
| F03-I3 | Lotação 5 e 30 POSTs paralelos → 5×202 e 25×409, duas rodadas | CA-F03-3 |
| F03-I4 | POST de compra em rascunho não cria ingresso (404 na API, erro na web) | CA-F03-X1 |
