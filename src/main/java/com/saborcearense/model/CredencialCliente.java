package com.saborcearense.model;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "credencial_cliente")
public class CredencialCliente {
    @Id
    @Column(length = 64)
    private String hash;

    @Column(nullable = false)
    private Long contaId;

    @Column(nullable = false, length = 20)
    private String tipo;

    @Column(nullable = false)
    private Instant expiraEm;

    public String getHash() { return hash; }
    public void setHash(String hash) { this.hash = hash; }
    public Long getContaId() { return contaId; }
    public void setContaId(Long contaId) { this.contaId = contaId; }
    public String getTipo() { return tipo; }
    public void setTipo(String tipo) { this.tipo = tipo; }
    public Instant getExpiraEm() { return expiraEm; }
    public void setExpiraEm(Instant expiraEm) { this.expiraEm = expiraEm; }
}
