package com.saborcearense.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.saborcearense.model.ContaCliente;

public interface ContaClienteRepository extends JpaRepository<ContaCliente, Long> {
    Optional<ContaCliente> findByEmail(String email);
}
