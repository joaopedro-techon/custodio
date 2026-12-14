# Etapa 5 — Refinar em tarefas (sigla + repo)

1. `node scripts/custodio.mjs gate 5`
2. Selecione os achados **URGENTE** de `04-seguranca/achados.json` (os PLANEJAR viram tarefas com `status: "adiada"`).
3. Agrupe: uma tarefa = um repo + uma mudança coesa (pode cobrir vários achados do mesmo repo). Achado AWS sem código → tarefa no repo `itau-<sigla>-infra-*` dono do recurso.
4. Para **cada** tarefa rode a skill **`custodio-autogrill`** e cole o resultado resumido no campo `autogrill`. Questões que ficaram sem resposta → `status: "bloqueada"` + `bloqueio: "<pergunta ao time>"`.
5. Grave `05-refinamento/backlog.json`:

```json
{
  "tarefas": [
    {
      "id": "SG2-001",
      "sigla": "sg2",
      "repo": "itau-sg2-app-devolucao",
      "titulo": "Limitar valor máximo de devolução",
      "achados": ["NEG-LIMITE-VALOR-1a2b3c4d"],
      "passos": ["Criar propriedade devolucao.valor-maximo", "Validar no DevolucaoService antes de creditar", "Retornar 422 com código DEV-LIMITE"],
      "criteriosAceite": ["Valor acima do limite é rejeitado", "Limite configurável por ambiente", "Tentativa rejeitada gera log de auditoria"],
      "testes": ["unitário: limite-1, limite, limite+1", "integração: endpoint retorna 422"],
      "autogrill": "Q1 limite por transação ou por dia? → por transação e por dia (evidência: ...)",
      "status": "pronta"
    }
  ]
}
```

6. `node scripts/custodio.mjs concluir 5` → valida o backlog e gera `05-refinamento/<sigla>.md` (um arquivo por sigla, pronto para virar card).

Valor de limite (ex.: teto de devolução) é decisão de negócio: proponha um valor com base em evidência (maior valor legítimo observado em testes/config), deixe **configurável** e marque no `autogrill` que o time deve confirmar.
