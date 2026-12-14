# Etapa 7 — Testar

`node scripts/custodio.mjs gate 7`. Para cada tarefa `implementada`:

| Tipo de mudança | Teste esperado |
|---|---|
| Regra de negócio Java | Unitário (JUnit 5) com bordas: limite-1, limite, limite+1, nulo, negativo. Integração com MockMvc/WebTestClient quando houver endpoint. |
| Integração AWS no código (SQS, S3, SNS) | Teste virtualizado com **Testcontainers + LocalStack** (ou WireMock para HTTP), se o repo já usa ou aceita a dependência de teste. |
| Terraform | `terraform validate` + teste `terraform test` (`*.tftest.hcl`) com `command = plan` validando o atributo corrigido. Sem credencial real. |
| Config/propriedade | Teste de contexto Spring que carrega a propriedade e falha sem ela. |

1. Escreva o teste **antes** de considerar a tarefa pronta; ele deve falhar sem a correção (confira com `git stash` se for barato).
2. Rode a suíte do módulo afetado: `./mvnw -q test` / `./gradlew test` / `terraform test`.
3. Grave `07-testes/<id>.md`:
   ```
   # <id> — testes
   Comando: <comando exato>
   Testes novos: <arquivo>: <casos>
   Resultado: PASSOU
   ```
   Sem build possível (dependência privada do JFrog, por exemplo) → `Resultado: NAO-APLICAVEL` + motivo + o teste escrito mesmo assim.

`node scripts/custodio.mjs concluir 7`.
