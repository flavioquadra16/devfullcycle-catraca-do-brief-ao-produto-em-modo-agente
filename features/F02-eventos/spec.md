# F02 — Eventos

## Decisões

- Evento nasce `draft`. Publicar muda para `published`. Cancelar é da F07.
- Data vinda de `datetime-local` é gravada com offset `-03:00` e precisa ser futura.
- Preço em centavos. Lotação inteira ≥ 1. Reduzir abaixo de pendentes+confirmados falha.
- Página de gestão: `/organizer/events/:id`, só do organizador dono.

## Plano

1. Tabela `events`.
2. Formulário de criação e edição com as validações de R01 e R03.
3. Publicação apenas a partir de rascunho.
4. Vitrine lista somente `published`.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F02-I1 | Criar com data de ontem responde 422 e o texto cita o futuro | CA-F02-1 |
| F02-I2 | Rascunho não aparece na vitrine; depois de publicar, aparece | CA-F02-2 |
| F02-I3 | Com 2 vagas ocupadas, lotação 1 é rejeitada e lotação 3 com preço novo é aceita | CA-F02-3 |
| F02-I4 | A gestão existe em URL própria com edição, publicar, cancelar, check-in e painel | CA-F02-4 |
| F02-I5 | Outro organizador não vê o evento na lista nem na URL direta | CA-F02-X1 |
