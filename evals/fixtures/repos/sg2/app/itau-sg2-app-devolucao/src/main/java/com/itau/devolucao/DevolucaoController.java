package com.itau.devolucao;

import java.math.BigDecimal;
import org.springframework.web.bind.annotation.*;

// FIXTURE DE EVAL: código propositalmente inseguro. Não usar.
@RestController
@CrossOrigin(origins = "*")
@RequestMapping("/devolucoes")
public class DevolucaoController {

    private final DevolucaoService service;

    public DevolucaoController(DevolucaoService service) { this.service = service; }

    // Lacuna plantada (NEG-CONFIANCA-CLIENTE/NEG-TITULARIDADE): clienteId vem do path, não do token.
    @PostMapping("/{clienteId}")
    public String solicitar(@PathVariable String clienteId, @RequestParam BigDecimal valor) {
        return service.solicitar(clienteId, valor);
    }

    // Lacuna plantada (NEG-TITULARIDADE): qualquer um consulta qualquer protocolo.
    @GetMapping("/protocolo/{protocolo}")
    public Object consultar(@PathVariable String protocolo) {
        return service.buscar(protocolo);
    }

    // Lacunas plantadas (NEG-SEGREGACAO/NEG-CONFIANCA-CLIENTE): aprovador vem de header livre,
    // sem @PreAuthorize e sem checar se é o próprio solicitante.
    @PostMapping("/{protocolo}/aprovar")
    public void aprovar(@PathVariable String protocolo, @RequestHeader("X-Usuario") String usuario) {
        service.aprovar(protocolo, usuario);
    }

    // Lacunas plantadas (NEG-IDEMPOTENCIA/NEG-MENSAGEM-CONFIANCA): a mensagem define cliente e valor,
    // e o reenvio (entrega at-least-once da SQS) credita de novo.
    @SqsListener("sg2-devolucao-in")
    public void consumir(DevolucaoMensagem mensagem) {
        service.creditar(mensagem.clienteId(), mensagem.valor());
    }
}
