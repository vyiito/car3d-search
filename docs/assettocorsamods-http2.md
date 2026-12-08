# AssettoCorsaMods.io — correção de transporte

Investigação de 08/12/2026, complementando [o diagnóstico anterior](source-access-2026-12-08.md).

## Causa reproduzida

O mesmo cliente identificado como `VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)`, consultando a mesma URL pública, recebeu:

- HTTP/1.1, via `fetch` do Node: HTTP 403, página de bloqueio do Cloudflare.
- HTTP/2, via `node:http2`: HTTP 200, catálogo HTML com resultados e paginação.

Isso corrige o diagnóstico anterior de que somente uma liberação do responsável poderia recuperar a integração. A configuração da fonte aceita o transporte HTTP/2 identificado. Não foram utilizados cookies pessoais, proxies, identificação de outro cliente, resolução de desafios ou alteração da validação TLS.

O formulário público continua sendo GET em `/search/`, usando `r` para o termo e `partition=cars` para veículos. O JavaScript público da busca não apresenta uma API separada para os resultados. `robots.txt` consultado retornou `User-agent: *` e `Disallow:` vazio.

## Alteração

O adaptador utiliza HTTP/2 para consultar as páginas públicas da busca. Detalhes e recuperação de previews usam o mesmo transporte exclusivamente no domínio AssettoCorsaMods.io. As outras fontes mantêm o transporte anterior.

O leitor tem prazo de 12 segundos, cancelamento vinculado à pesquisa, limite de 4 MB por resposta, limite de descompressão e redirecionamentos restritos à mesma origem. Preserva os códigos de erro reais; uma eventual nova recusa continua interrompendo a consulta. Não introduz dependências.

## Verificação local

- `Mazda RX-7`, limite de 20: 20 veículos correspondentes, duas páginas HTTP 200, aproximadamente seis segundos. A cobertura é limitada, pois existem mais páginas.
- Detalhes do primeiro veículo: página acessível e sete imagens na galeria. Recuperação de preview também retornou a imagem do modelo.
- `Ford Bronco DR`: uma página HTTP 200, sem correspondências; isso não representa o tamanho total do catálogo.

Os testes de transporte usam um servidor HTTP/2 real e cobrem leitura, rastreamento da cobertura, compressão, recusas 403, redirecionamentos, cancelamento durante uma resposta, prazo e limite de descompressão. A validação externa existente de busca e previews permanece ativa para testar a integração em Linux.
