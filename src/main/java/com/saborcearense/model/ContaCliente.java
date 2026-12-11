package com.saborcearense.model;

import java.util.HashSet;
import java.util.Set;

import jakarta.persistence.Column;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;

@Entity
@Table(name = "conta_cliente")
public class ContaCliente {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 254)
    private String email;

    @Column(nullable = false, length = 100)
    private String senhaHash;

    @Column(nullable = false)
    private boolean emailConfirmado;

    private Boolean cadastroSemConfirmacao;
    private Boolean enderecosMigrados;

    @Column(length = 150)
    private String nome;

    @Column(length = 30)
    private String telefone;

    @Column(length = 250)
    private String endereco;

    @Column(length = 100)
    private String bairro;

    @Column(length = 250)
    private String referencia;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "conta_cliente_favorito", joinColumns = @JoinColumn(name = "conta_id"))
    @Column(name = "produto_id", nullable = false)
    private Set<Long> favoritos = new HashSet<>();

    public Long getId() { return id; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getSenhaHash() { return senhaHash; }
    public void setSenhaHash(String senhaHash) { this.senhaHash = senhaHash; }
    public boolean isEmailConfirmado() { return emailConfirmado; }
    public void setEmailConfirmado(boolean emailConfirmado) { this.emailConfirmado = emailConfirmado; }
    public Boolean getCadastroSemConfirmacao() { return cadastroSemConfirmacao; }
    public void setCadastroSemConfirmacao(Boolean cadastroSemConfirmacao) { this.cadastroSemConfirmacao = cadastroSemConfirmacao; }
    public Boolean getEnderecosMigrados() { return enderecosMigrados; }
    public void setEnderecosMigrados(Boolean enderecosMigrados) { this.enderecosMigrados = enderecosMigrados; }
    public String getNome() { return nome; }
    public void setNome(String nome) { this.nome = nome; }
    public String getTelefone() { return telefone; }
    public void setTelefone(String telefone) { this.telefone = telefone; }
    public String getEndereco() { return endereco; }
    public void setEndereco(String endereco) { this.endereco = endereco; }
    public String getBairro() { return bairro; }
    public void setBairro(String bairro) { this.bairro = bairro; }
    public String getReferencia() { return referencia; }
    public void setReferencia(String referencia) { this.referencia = referencia; }
    public Set<Long> getFavoritos() { return favoritos; }
}
