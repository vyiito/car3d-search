# AssettoCorsaMods.io — validação de 08/12/2026

## Situação

A integração cadastra a fonte e tenta consultar seu catálogo. Quando a fonte recusa o acesso, a interface mostra o bloqueio e oferece a busca no site original. Publicar esse cadastro não garante disponibilidade da consulta automática.

A navegação normal no navegador abriu a busca pública por `Mazda RX-7`, mostrou 279 resultados da fonte e permitiu avançar para a página 2. Esse total inclui correspondências aproximadas, como RX-8; não representa 279 resultados exatos do VJ. Foram observados títulos, miniaturas e URLs individuais das duas páginas.

O processo Node local, com identificação `VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)`, recebeu:

- `GET /robots.txt`: HTTP 200, `User-agent: *` e `Disallow:` vazio.
- `GET /search/?partition=cars&r=Mazda%20RX-7`: HTTP 403, página `Attention Required! | Cloudflare`.
- `GET /`: o mesmo HTTP 403.

O arquivo robots não restringe as rotas consultadas. Isso não remove a recusa HTTP nem substitui uma liberação da fonte. O sucesso no navegador não comprova acesso pelo backend.

O serviço existente do Render está ligado à branch `main`. A publicação usa o deploy automático desse serviço e do GitHub Pages. A consulta a partir do processo remoto deve ser verificada após o deploy; os testes locais não comprovam a disponibilidade nesse ambiente. Não é necessário criar serviços nem alterar credenciais ou configuração.

## Código e testes

- Preserva `partition=cars` e `r` ao seguir links de paginação que omitem esses parâmetros.
- Interrompe as próximas variantes de consulta após uma recusa de acesso. Antes, `Mazda RX-7 FD3S` fazia duas requisições recusadas; o teste agora exige uma única requisição. O comportamento é habilitado somente para este adapter.
- Mantém a cobertura incompleta e o erro explícito após recusa. Não transforma bloqueio em catálogo vazio ou paginação concluída.
- Os testes usam metadados públicos realmente observados nas duas páginas, com marcação reconstruída a partir da estrutura vista. Não apresentam essas respostas simuladas como requisições HTTP bem-sucedidas do servidor.
- Verifica que RX-8 não entra na consulta exata RX-7, cada veículo mantém sua própria miniatura, a data de publicação não vira ano do carro e preço desconhecido continua desconhecido.
- 92 testes do servidor, verificação de tipos e build aprovados localmente.

O adapter segue somente páginas de carros e a paginação publicada, sem baixar arquivos de mods. Não usa cookies pessoais, extensões, proxies, alteração de identidade de navegador ou resolução de desafios.

## Para liberar a consulta automática

É necessário um acesso aceito pela fonte para o backend, por exemplo uma integração fornecida pelo responsável ou liberação das consultas identificadas do VJ. Nenhum contato externo foi enviado.

Depois de obter esse acesso, executar a validação ao vivo e confirmar resultados e miniaturas pelo backend. Enquanto persistir a recusa, o cadastro fica disponível com a limitação explícita e o link para a busca original. Os testes HTTP ao vivo continuam sendo necessários para confirmar a obtenção automática de modelos; não foram desativados para produzir um resultado verde.

Referências: https://assettocorsamods.io/search/ , https://assettocorsamods.io/robots.txt e https://github.com/vyiito/car3d-search/pull/21 .
