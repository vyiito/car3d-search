# Correspondência de veículos e consulta de motores

A ordenação padrão é **Correspondência de palavras**. O modelo principal continua obrigatório: compartilhar apenas marca, ano ou versão não torna um veículo relacionado. Grafias normalizadas como RX-7/RX7 e Type RS/TypeRS são equivalentes; RS e RS-R continuam versões distintas.

Todos os termos confirmados formam o primeiro nível. Depois vêm versões próximas com o ano solicitado, modelos sem ano confirmado e modelos de outros anos. Dentro de cada nível, mais termos correspondentes e anos mais próximos elevam o resultado. Ano ausente permanece desconhecido. Descrições, tags amplas de publicação e recomendações não estabelecem identidade ou versão exata. Os filtros explícitos de intervalo de ano continuam restritivos. A URL antiga com `sort=Relevância` é aceita como alias da nova ordenação.

O índice do AssettoCorsaMods.io classifica o catálogo inteiro antes de paginar. Para consultas com ano ou marcador de versão, fontes ao vivo que devolveram poucos resultados podem receber uma segunda consulta sem esses detalhes. A resposta é sempre classificada contra a pesquisa original. A ampliação usa o tempo e as páginas restantes; não repete recusas de acesso. Resultados exatos já obtidos são preservados se a ampliação falhar.

`GET /api/engines?q=...` consulta a API pública da Wikipedia. A pesquisa resolve títulos e aliases verificados, lê os motores das infoboxes e cruza geração e período de produção. Sem informação suficiente, retorna `not-found`; com alternativas, retorna `choose-engine`. O parâmetro `engine` só aceita o identificador de uma opção obtida para aquela pesquisa. Não escolhe arbitrariamente mercado, motorização ou versão.

As sugestões vêm apenas da seção de aplicações com o mesmo código do motor. Seções de variantes próximas, transmissões e o próprio modelo pesquisado ficam fora. Se a fonte não permitir confirmar outra aplicação, a interface informa isso. Os links abrem uma busca no próprio VJ em nova guia e exibem as referências consultadas. O painel identifica motores de fábrica, não motores eventualmente trocados em mods.

A consulta auxiliar não bloqueia os resultados principais. Há duas consultas de motor simultâneas, limite de fila, tempo total de 25 segundos por consulta no servidor e respostas de até 3 MB. O navegador pode repetir uma falha transitória uma vez, com prazo total de 45 segundos; recusas de acesso não são repetidas automaticamente. Metadados são mantidos em cache por um dia; buscas sem confirmação por cinco minutos. HTML externo não é inserido na interface. Erros de acesso e indisponibilidade retornam HTTP 503, distinguindo falha de consulta de ausência de informação.

Referências da integração: [MediaWiki Search](https://www.mediawiki.org/wiki/API:Search), [MediaWiki Parse](https://www.mediawiki.org/wiki/API:Parse). As páginas específicas de veículo e motor são vinculadas em cada resultado do painel.
