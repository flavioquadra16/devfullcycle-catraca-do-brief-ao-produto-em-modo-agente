# Plano F04

1. Calcular aprovação e `dueAt` a partir dos 4 últimos dígitos.
2. Gravar esses campos no ingresso pendente.
3. No worker, reler o ingresso dentro de uma transação e atualizar só se ainda estiver pendente e o evento não estiver cancelado.
4. Provar as faixas de 2–5 s e 30–40 s sem dormir esses segundos: o teste lê `delayMs`.
