# Catálogo indexado de AssettoCorsaMods.io

O catálogo só pode ser publicado depois de todas as páginas anunciadas terem sido lidas sem falhas e de a contagem coletada cobrir a informada pela fonte. A coleta inicial e a publicação precisam ser verificadas antes de declarar a busca completa disponível.

As mudanças HTTP/2 passaram na máquina local e no GitHub, mas o servidor Render continuou recebendo HTTP 403 mesmo após ser alinhado ao Node 22. A origem do bloqueio na infraestrutura da fonte não é controlada pelo projeto.

O coletor consulta todas as páginas públicas de carros e armazena somente metadados, links e previews. A fonte anunciou aproximadamente 18 mil entradas em mais de 1.200 páginas durante a investigação. Pistas, skins e aplicativos ficam fora desse catálogo. A quantidade muda com os novos uploads.

`scripts/sync-assettocorsamods.mjs` usa HTTP/2 com identificação do VJ, conexão reutilizada, compressão e até três leituras concorrentes com intervalo. Deduplica por URL, verifica novamente o total ao terminar, consulta novas páginas de cauda e revisita os lançamentos para acomodar uploads durante a leitura. Checkpoints permitem retomar uma coleta recente. Uma falha interrompe novas leituras e impede a publicação como completa. Não baixa arquivos de modelos.

`scripts/publish-assettocorsamods.mjs` valida a conclusão e publica o JSON na branch `catalog-data`, sem alterar a branch do aplicativo ou reiniciar o conversor. O JSON mantém um modelo por linha para reduzir o crescimento do histórico Git. O workflow `assettocorsamods-catalog.yml` faz uma coleta diária às 04:15 UTC, após verificar robots.txt. Uma coleta que falhar mantém o último índice completo.

O servidor procura em todo o índice válido, com cache de 15 minutos e idade máxima de sete dias. Índices incompletos, inválidos ou antigos são recusados; na ausência de um índice utilizável, a consulta nativa continua disponível e informa os erros reais. A interface distingue consulta ao índice de consulta ao site, exibe data, quantidade e páginas coletadas. O botão de carregar mais avança pelo índice, sem limitar permanentemente uma fonte aos primeiros 200 resultados. Detalhes e previews indisponíveis ao leitor direto podem recuperar os metadados do modelo correspondente no índice, com proveniência indicada.

O índice representa páginas públicas lidas durante uma janela de coleta, não um snapshot transacional da fonte. Mudanças, exclusões e páginas protegidas da fonte não podem ser declaradas cobertas sem verificação.
