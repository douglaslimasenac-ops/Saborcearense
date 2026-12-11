package com.saborcearense.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.saborcearense.model.EnderecoCliente;

public interface EnderecoClienteRepository extends JpaRepository<EnderecoCliente, Long> {
    List<EnderecoCliente> findByContaIdOrderByIdAsc(Long contaId);
    Optional<EnderecoCliente> findByIdAndContaId(Long id, Long contaId);
}
