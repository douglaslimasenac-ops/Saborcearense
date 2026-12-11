package com.saborcearense.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.saborcearense.model.ContaCliente;

import jakarta.persistence.LockModeType;

public interface ContaClienteRepository extends JpaRepository<ContaCliente, Long> {
    Optional<ContaCliente> findByEmail(String email);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from ContaCliente c where c.id = :id")
    Optional<ContaCliente> bloquearPorId(@Param("id") Long id);
}
