# F04 — Gateway simulado

## Decisões

- O número do cartão não é armazenado. No momento da compra grava-se só `gateway_approve` e `gateway_due_at`.
- Um `setInterval` chama `applyDuePayments`. A transição só ocorre se o ingresso ainda está `pending` e o evento não está `cancelled`.
- Prazos do brief: 0001 aprova em 2–5 s; 0002 recusa em 2–5 s; 0003 aprova em 30–40 s; 0004 recusa em 30–40 s; outro final recusa em 2–5 s.
- `GATEWAY_FAST=1` encolhe esses prazos para o teste automatizado. O modo padrão (subida pelo Docker, sem essa variável) usa os prazos do brief.
- Cartão fora de 16 dígitos é rejeitado antes do INSERT.

## Plano

1. `planGateway` com a tabela de finais.
2. Worker que promove ou recusa o pendente vencido.
3. Recusa libera a vaga porque `declined` não entra na conta de ocupados.
4. Teste de faixa de atraso com ambiente vazio, sem `GATEWAY_FAST`.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F04-I1 | Final 0001 fica confirmado; final 0002 fica recusado e a vaga volta | CA-F04-1, CA-F04-X1 |
| F04-I2 | `planGateway` sem fast mode devolve atrasos nas faixas do brief; cartão `123` não cria ingresso | CA-F04-2 |
