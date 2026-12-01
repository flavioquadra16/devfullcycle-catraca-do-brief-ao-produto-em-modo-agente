# F08 — Painel

## Decisões

- Os números saem de `eventStats`, lendo os ingressos do evento.
- Confirmados incluem quem já fez check-in. Check-ins são o subconjunto confirmado com `checked_in`.
- Receita soma `price_cents` gravado em cada ingresso confirmado, não o preço atual do evento.
- Estornados não entram na receita. Vagas de evento cancelado são zero.
- Formato da receita: `R$ 350,00`.

## Plano

1. Calcular as seis métricas de R12.
2. Renderizar na página de gestão com classes estáveis para o teste.
3. Cruzar com mudança de preço e com o estorno.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F08-I1 | Painel com 3 confirmados, receita `R$ 350,00` e, depois do check-in, check-ins 1 | CA-F08-1, CA-F08-X1 |
| F08-I2 | Depois do cancelamento: confirmados 0, receita `R$ 0,00`, estornados 1, vagas 0 | CA-F08-X2 |
