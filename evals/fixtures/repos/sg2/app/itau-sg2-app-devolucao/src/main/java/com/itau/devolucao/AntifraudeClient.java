package com.itau.devolucao;

import java.math.BigDecimal;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

// FIXTURE DE EVAL: código propositalmente inseguro. Não usar.
@Component
public class AntifraudeClient {

    private final RestClient http = RestClient.create("https://antifraude.interno");

    // Lacuna plantada (NEG-FALHA-ABERTA): timeout ou erro do antifraude libera a operação.
    public boolean permitido(String clienteId, BigDecimal valor) {
        try {
            return Boolean.TRUE.equals(http.get().uri("/avaliar?cliente={c}&valor={v}", clienteId, valor).retrieve().body(Boolean.class));
        } catch (Exception e) {
            return true;
        }
    }
}
