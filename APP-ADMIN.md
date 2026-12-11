# Aplicativo do painel administrativo

O painel pode ser instalado como aplicativo web (PWA) no Android e no computador. É o mesmo painel, com login e dados do servidor. Não é necessário publicá-lo em uma loja.

## Instalação

Depois de publicar esta versão do site em HTTPS:

- **Android:** abra `admin.html` no Chrome, toque em **Instalar aplicativo** quando aparecer ou use o menu do navegador e escolha **Instalar app** ou **Adicionar à tela inicial**.
- **Computador:** abra o painel no Chrome ou Edge e use o botão de instalação quando aparecer, ou a opção de instalar aplicativo no menu ou na barra de endereços.

Os nomes das opções variam conforme a versão do navegador. O aplicativo abrirá pelo ícone do Sabor Cearense; o acesso continua protegido pelo login administrativo.

## Funcionamento

O aplicativo precisa de internet para entrar, consultar e atualizar pedidos. Se a conexão cair, uma mensagem será exibida; ao abrir o painel sem rede, aparece uma página para tentar novamente. Pedidos, credenciais e respostas da API não são armazenados no cache offline do aplicativo.

O aplicativo web não cria bolinha flutuante sobre outros aplicativos, nem garante alertas em segundo plano quando está fechado ou minimizado. A impressão automática é independente: requer o agente Windows e a configuração descritos em [instruções de impressão](impressao/INSTRUCOES.md). A impressão manual pelo painel permanece disponível. Ambas exibem a data e o horário em que o pedido foi recebido, no fuso de São Paulo.

Os horários antigos foram gravados sem informação de fuso. Caso o fuso do servidor tenha mudado desde o registro, a conversão desses pedidos pode ficar incorreta.

## Cardápio e pedido administrativo

Após entrar no painel, use **Cardápio / Pedido de teste** para montar uma sacola administrativa mesmo com o restaurante fechado. Para alterar produtos, preços ou disponibilidade, use **Editar cardápio no painel**. A sacola administrativa é separada da sacola de clientes.

O pedido enviado nesse modo é **real**: aparece no painel, no histórico e no financeiro, e pode ser impresso. Clientes continuam impedidos de enviar pedidos enquanto o restaurante estiver fechado.

## Contas de clientes

O cliente pode comprar sem conta ou cadastrar seu e-mail e uma senha, sem confirmação de e-mail por enquanto. Isso não comprova que ele é dono do endereço informado. Com a conta, ele pode salvar nome, telefone e endereço, consultar os pedidos feitos enquanto estava conectado, repetir pedidos com preços atuais e guardar favoritos. Pedidos anteriores ao cadastro não são vinculados à conta.

Entrada, cadastro e recuperação possuem telas separadas. O cardápio oferece acesso à conta e mostra o primeiro nome do cliente após a entrada. Na conta, o menu abre seções separadas para pedidos, favoritos, endereços e dados; no celular, o botão de três linhas abre e fecha esse menu, que permanece lateral no computador. Os produtos possuem links para o cardápio. Em Favoritos, a busca encontra pratos pelo nome, inclusive os temporariamente indisponíveis. Quando faltar nome ou algum dado de entrega, a área da conta sugere completar o perfil.

No cardápio, clientes conectados têm um atalho para seus pedidos. No acompanhamento, a conta mostra os pedidos recentes e abre o mais recente quando nenhum número foi informado; links explícitos e a busca manual continuam funcionando. Para visitantes sem conta, permanece a consulta pelo último número salvo no aparelho ou pelo número digitado.

Na página da conta, todos os pedidos em andamento aparecem automaticamente, cada um com sua linha do tempo e status atualizado a cada sete segundos enquanto a página estiver aberta. O histórico apresenta cada pedido com data, status, itens e total, além dos atalhos para pedir novamente e abrir o acompanhamento completo com o chat. Pedidos entregues ou cancelados permanecem no histórico.

Para envio de e-mails, configure no ambiente do Render `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `CONTAS_EMAIL_FROM` e `CONTAS_PUBLIC_URL` (URL HTTPS pública, sem barra final). Use um serviço SMTP com autenticação e STARTTLS, geralmente na porta 587. Guarde credenciais apenas nas variáveis do ambiente. Sem essa configuração, a recuperação de senha fica indisponível. Mesmo após configurá-la, contas criadas sem confirmação não recebem links de recuperação, para não entregar dados a outra pessoa dona do endereço informado; será necessário implementar sua confirmação segura posteriormente. O plano gratuito do Render bloqueia as portas SMTP 25, 465 e 587.

O cliente gerencia seus dados e endereços em Minha conta; os dados digitados no checkout são usados no pedido, sem alterar o cadastro. Contas, senhas protegidas por hash, dados salvos, favoritos e pedidos vinculados ficam no banco de dados. A limpeza de histórico no painel oculta os pedidos vinculados a contas no painel, mas os preserva no histórico do cliente. Em produção, configure e mantenha um PostgreSQL persistente com backup; o H2 em memória usado sem `DATABASE_URL` perde os dados ao reiniciar.

Clientes podem cadastrar, editar e excluir vários endereços e escolher um principal. No checkout, o principal é preenchido automaticamente e outro endereço salvo pode ser selecionado; a taxa é sempre a atual do bairro. Para guardar um endereço novo, o cliente deve cadastrá-lo em Minha conta. O endereço antigo da conta é importado na primeira consulta aos endereços. A atualização exige a criação da tabela `endereco_cliente` e da coluna `enderecos_migrados` em `conta_cliente` pelo Hibernate (`JPA_DDL_AUTO=update`) ou por migração equivalente.
