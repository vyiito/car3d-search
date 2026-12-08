# Acesso às fontes — 08/12/2026

## Vertex Warehouse

A consulta pública local redirecionou para https://maintenance.vertex-warehouse.com/ com HTTP 200. O aviso oficial informa que o site e o dashboard estão offline durante uma reconstrução, com previsão de lançamento em **15/12/2026, 00:00 WIB (UTC+7)**. Essa previsão corresponde a **14/12/2026, 14:00 em Brasília**; é um anúncio da fonte, não uma garantia de disponibilidade.

A mesma consulta na API publicada retornou HTTP 403 antes do redirecionamento. O adaptador agora distingue o aviso de manutenção de um catálogo vazio, incluindo a data anunciada quando disponível. Se o catálogo recusar a consulta, é feita apenas uma leitura opcional, limitada a 3,5 segundos, do aviso público de manutenção; nenhum catálogo é buscado por essa rota. Se o aviso estiver inacessível ou deixar de anunciar manutenção, o erro original é preservado.

Manutenção gera cobertura parcial, zero páginas de catálogo e pausa de cinco minutos entre consultas automáticas, inclusive entre veículos diferentes. Uma nova busca explícita pode verificar a recuperação. Páginas HTTP 200 sem os dados reconhecidos do catálogo também deixam de ser classificadas como paginação concluída. O funcionamento do catálogo quando voltar é coberto por testes com dados de resposta.

## AssettoCorsaMods.io

A consulta `https://assettocorsamods.io/search/?partition=cars&r=Mazda%20RX-7` continua retornando HTTP 403 ao cliente identificado e à API publicada. O servidor apresenta uma recusa do Cloudflare. A consulta original, seus filtros de carros e sua paginação estão implementados; o bloqueio impede receber os modelos.

As páginas públicas [About](https://assettocorsamods.io/about/), [Terms](https://assettocorsamods.io/terms/) e [Contact](https://assettocorsamods.io/contact/) consultadas não documentam uma API de integração. Isso não comprova que não exista uma API privada. O contato oficial publicado é `assettocorsamods@protonmail.com`.

O próximo passo para recuperar a consulta automática é obter do responsável uma forma autorizada de integração (API/feed ou liberação do cliente identificado). Nenhuma mensagem foi enviada. A interface mantém o motivo HTTP 403 e o link da busca original; não apresenta resultados simulados nem considera o catálogo consultado.

## Reprodução e testes

`node --test server/test/vertex.test.js` cobre manutenção com HTTP 200, redirecionamento para o aviso oficial, catálogo recusado com aviso acessível, aviso ausente/inacessível, estrutura desconhecida, pausa entre consultas e recuperação do catálogo. `tests/search.spec.ts` verifica que manutenção e bloqueio aparecem com mensagens distintas e não removem os resultados de fontes saudáveis.
