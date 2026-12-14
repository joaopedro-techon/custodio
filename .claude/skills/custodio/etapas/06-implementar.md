# Etapa 6 — Implementar (gerador ⇄ avaliador)

`node scripts/custodio.mjs gate 6`. Para cada tarefa com `status: "pronta"`, uma de cada vez:

1. `node scripts/custodio.mjs branch <id>` → cria `feature/security-custodia-<sigla>-<id>-<slug>` a partir da develop. (O hook bloqueia editar repo que está na develop.)
2. Implemente a menor mudança que cumpre os critérios de aceite. Siga o estilo do repo (mesmos pacotes, nomes, framework de teste). Terraform: rode `terraform fmt` e `terraform validate` (nunca `apply`).
3. Chame o subagente **`custodio-revisor`** com: id da tarefa, critérios de aceite e o `git -C <repo> diff develop`. Ele devolve nota 1–5 por critério e a lista de correções.
4. Nota < 5 em qualquer critério → corrija e chame de novo. **Máximo 3 rodadas.** Após 3, marque `status: "bloqueada"` com o motivo.
5. Escreva `06-implementacao/<id>.md`:
   ```
   # <id> — <título>
   Repo: <repo> · Branch: <branch>
   ## Mudanças
   - arquivo: o que mudou e por quê (1 linha cada)
   ## Revisão
   Rodadas: N · Notas finais: critério → nota
   ```
6. Atualize o `status` da tarefa no `backlog.json` para `implementada`.

Tarefas `adiada`/`bloqueada` ficam como estão. `node scripts/custodio.mjs concluir 6`.
