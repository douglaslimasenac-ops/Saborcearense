package com.saborcearense.repository;

import java.time.Instant;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.saborcearense.model.CredencialCliente;

import jakarta.persistence.LockModeType;

public interface CredencialClienteRepository extends JpaRepository<CredencialCliente, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from CredencialCliente c where c.hash = :hash")
    Optional<CredencialCliente> bloquearPorHash(@Param("hash") String hash);

    void deleteByContaIdAndTipo(Long contaId, String tipo);
    @Modifying
    @Query("delete from CredencialCliente c where c.expiraEm < :instante")
    void deleteByExpiraEmBefore(@Param("instante") Instant instante);
}
