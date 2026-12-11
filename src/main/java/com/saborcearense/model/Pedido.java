package com.saborcearense.model;

import jakarta.persistence.*;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneId;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Digits;

@Entity
@Table(name = "pedidos")
public class Pedido {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "numero_pedido", unique = true)
    private Long numeroPedido;

    @Column(nullable = false)
    private String status = "RECEBIDO"; // RECEBIDO, PREPARO, ENTREGA, ENTREGUE

    @NotBlank
    private String clienteNome;
    @NotBlank
    private String telefone;
    @NotBlank
    private String endereco;
    @NotBlank
    private String formaPagamento;
    @JsonIgnore
    @Column(name = "conta_cliente_id")
    private Long contaClienteId;
    @JsonIgnore
    private Boolean historicoOcultoAdmin;
    @NotNull
    @DecimalMin(value = "0.00")
    private BigDecimal valorTotal;
    @Digits(integer = 8, fraction = 2)
    @DecimalMin(value = "0.00")
    @Column(precision = 10, scale = 2)
    private BigDecimal trocoPara;
    @Lob
    private String itens;
    @Column(length = 500)
    private String observacao;
    @Transient
    private String bairroEntrega;
    private LocalDateTime dataCriacao = LocalDateTime.now();
    private LocalDateTime previsaoEntregaInicio;
    private LocalDateTime previsaoEntregaFim;
    @JsonIgnore
    private Boolean impressaoPendente;
    @Lob
    @JsonIgnore
    private String comprovantePix;
    @Column(length = 100)
    private String comprovantePixTipo;
    @Column(length = 255)
    private String comprovantePixNome;

    @Column(length = 40)
    private String pagamentoStatus;
    @Column(length = 100)
    private String pagbankPedidoId;
    @Column(length = 600)
    private String pixCopiaECola;
    @JsonIgnore
    @Column(length = 36)
    private String pagamentoReferencia;
    @JsonIgnore
    @Column(length = 36)
    private String pagamentoToken;

    public Pedido() {}

    public String getPagamentoStatus() { return pagamentoStatus; }
    public void setPagamentoStatus(String pagamentoStatus) { this.pagamentoStatus = pagamentoStatus; }
    public String getPagbankPedidoId() { return pagbankPedidoId; }
    public void setPagbankPedidoId(String pagbankPedidoId) { this.pagbankPedidoId = pagbankPedidoId; }
    public String getPixCopiaECola() { return pixCopiaECola; }
    public void setPixCopiaECola(String pixCopiaECola) { this.pixCopiaECola = pixCopiaECola; }
    public String getPagamentoReferencia() { return pagamentoReferencia; }
    public void setPagamentoReferencia(String pagamentoReferencia) { this.pagamentoReferencia = pagamentoReferencia; }
    public String getPagamentoToken() { return pagamentoToken; }
    public void setPagamentoToken(String pagamentoToken) { this.pagamentoToken = pagamentoToken; }

    // --- GETTERS E SETTERS ---
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getNumeroPedido() { return numeroPedido; }
    public void setNumeroPedido(Long numeroPedido) { this.numeroPedido = numeroPedido; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getClienteNome() { return clienteNome; }
    public void setClienteNome(String clienteNome) { this.clienteNome = clienteNome; }
    public String getTelefone() { return telefone; }
    public void setTelefone(String telefone) { this.telefone = telefone; }
    public String getEndereco() { return endereco; }
    public void setEndereco(String endereco) { this.endereco = endereco; }
    public String getFormaPagamento() { return formaPagamento; }
    public void setFormaPagamento(String formaPagamento) { this.formaPagamento = formaPagamento; }
    public Long getContaClienteId() { return contaClienteId; }
    public void setContaClienteId(Long contaClienteId) { this.contaClienteId = contaClienteId; }
    public BigDecimal getValorTotal() { return valorTotal; }
    public void setValorTotal(BigDecimal valorTotal) { this.valorTotal = valorTotal; }
    public BigDecimal getTrocoPara() { return trocoPara; }
    public void setTrocoPara(BigDecimal trocoPara) { this.trocoPara = trocoPara; }
    @JsonIgnore
    @AssertTrue(message = "O valor para troco deve ser maior ou igual ao total e só pode ser informado para pagamento em dinheiro")
    public boolean isTrocoValido() {
        return trocoPara == null || ("Dinheiro".equalsIgnoreCase(formaPagamento)
                && valorTotal != null && trocoPara.compareTo(valorTotal) >= 0);
    }
    public String getItens() { return itens; }
    public void setItens(String itens) { this.itens = itens; }
    public String getObservacao() { return observacao; }
    public void setObservacao(String observacao) { this.observacao = observacao; }
    public String getBairroEntrega() { return bairroEntrega; }
    public void setBairroEntrega(String bairroEntrega) { this.bairroEntrega = bairroEntrega; }
    public LocalDateTime getDataCriacao() { return dataCriacao; }
    public void setDataCriacao(LocalDateTime dataCriacao) { this.dataCriacao = dataCriacao; }
    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public LocalDateTime getDataCriacaoRestaurante() {
        return dataCriacao == null ? null : dataCriacao.atZone(ZoneId.systemDefault())
                .withZoneSameInstant(ZoneId.of("America/Sao_Paulo")).toLocalDateTime();
    }
    public LocalDateTime getPrevisaoEntregaInicio() { return previsaoEntregaInicio; }
    public void setPrevisaoEntregaInicio(LocalDateTime previsaoEntregaInicio) { this.previsaoEntregaInicio = previsaoEntregaInicio; }
    public LocalDateTime getPrevisaoEntregaFim() { return previsaoEntregaFim; }
    public void setPrevisaoEntregaFim(LocalDateTime previsaoEntregaFim) { this.previsaoEntregaFim = previsaoEntregaFim; }
    public Boolean getImpressaoPendente() { return impressaoPendente; }
    public void setImpressaoPendente(Boolean impressaoPendente) { this.impressaoPendente = impressaoPendente; }
    public String getComprovantePix() { return comprovantePix; }
    public void setComprovantePix(String comprovantePix) { this.comprovantePix = comprovantePix; }
    public String getComprovantePixTipo() { return comprovantePixTipo; }
    public void setComprovantePixTipo(String comprovantePixTipo) { this.comprovantePixTipo = comprovantePixTipo; }
    public String getComprovantePixNome() { return comprovantePixNome; }
    public void setComprovantePixNome(String comprovantePixNome) { this.comprovantePixNome = comprovantePixNome; }
    public boolean isComprovantePixDisponivel() { return comprovantePix != null && !comprovantePix.isBlank(); }
}
