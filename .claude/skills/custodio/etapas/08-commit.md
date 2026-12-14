# Etapa 8 — Commit

`node scripts/custodio.mjs gate 8`. Para cada tarefa `implementada`:

```
node scripts/custodio.mjs commit <id>
```

O script confere a branch (`feature/security-custodia-<sigla>-<id>-<slug>`), exige `07-testes/<id>.md`, faz o commit com mensagem padrão e registra em `08-commits/commits.json`.
**Não** use `git commit`/`git push` direto. O push fica com o humano (`correcao.permitirPush`).

`node scripts/custodio.mjs concluir 8` e faça o resumo final descrito no SKILL.md.
