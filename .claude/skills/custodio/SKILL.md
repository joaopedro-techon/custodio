---
name: custodio
description: Workflow determinístico de segurança do Custódio. Clona os repos da plataforma, analisa a develop, documenta arquitetura (draw.io), audita AWS/Terraform/Java/regras de negócio, refina, corrige, testa e commita em feature/security-custodia-*. Use quando pedirem auditoria, análise de segurança da plataforma, ou "/custodio".
argument-hint: "[completo | ate <n> | etapa <n> | retomar]"
---

# /custodio — workflow de 8 etapas

Argumento: `completo` (padrão) roda 1→8 · `ate <n>` para na etapa n · `etapa <n>` roda só a n (o gate exige as anteriores) · `retomar` continua de onde parou (`node scripts/custodio.mjs estado`).

## Protocolo de cada etapa (não negociável)

```
node scripts/custodio.mjs gate <n>        # falhou? pare e faça a etapa pendente
→ leia SÓ o arquivo da etapa em etapas/   # carregue sob demanda, nunca todos
→ execute
node scripts/custodio.mjs concluir <n>    # falhou? corrija o que ele listar e repita
```

Na primeira vez da sessão: `node scripts/custodio.mjs doctor`. Se houver FALHA, pare e mostre como resolver.
Para uma execução nova (não `retomar`): `node scripts/custodio.mjs iniciar`.

## Etapas

| # | Etapa | Instruções | Saída (`workspace/saida/`) |
|---|---|---|---|
| 1 | Clonar por sigla/tipo | [etapas/01-02-sync.md](etapas/01-02-sync.md) | `01-sync/` |
| 2 | Switch develop + pull | [etapas/01-02-sync.md](etapas/01-02-sync.md) | `01-sync/` |
| 3 | Documentar plataforma | [etapas/03-documentar.md](etapas/03-documentar.md) | `03-plataforma/` |
| 4 | Relatório de segurança | [etapas/04-seguranca.md](etapas/04-seguranca.md) | `04-seguranca/` |
| 5 | Refinar em tarefas | [etapas/05-refinar.md](etapas/05-refinar.md) | `05-refinamento/` |
| 6 | Implementar correções | [etapas/06-implementar.md](etapas/06-implementar.md) | `06-implementacao/` |
| 7 | Testar | [etapas/07-testar.md](etapas/07-testar.md) | `07-testes/` |
| 8 | Commit | [etapas/08-commit.md](etapas/08-commit.md) | `08-commits/` |

## Orçamento de contexto

- Subagentes devolvem **resumos**, nunca código bruto. Só você vê o plano e o merge.
- No máximo 6 subagentes em paralelo por lote.
- Nunca leia `aws-snapshot/` inteiro: use os achados de `parciais/aws.json` e abra só o JSON do recurso citado.

## Ao final

Responda ao humano em até 10 linhas: contagem de achados por severidade, top 5 urgentes, tarefas commitadas (repo + branch) e o caminho de `04-seguranca/relatorio.md`.
