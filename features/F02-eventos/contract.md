# Contrato F02

| Item | Como verificar | Critério do PRD |
| --- | --- | --- |
| F02-I1 | POST de criação com início ontem → 422 | CA-F02-1 (R01) |
| F02-I2 | Vitrine sem o rascunho; com o evento depois de Publicar | CA-F02-2 (R02) |
| F02-I3 | Edição para lotação abaixo das ocupadas → 422; lotação maior e preço novo → 200 | CA-F02-3 (R03) |
| F02-I4 | GET `/organizer/events/{id}` mostra os blocos de painel, check-in e edição | CA-F02-4 (R04) |
| F02-I5 | Organizador B não recebe o nome do evento de A | CA-F02-X1 (R13) |
