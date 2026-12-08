# Alternativa de catálogo indexado

Estado: coletor preparado para revisão; não ativado em produção.

As mudanças HTTP/2 passaram na máquina local e no GitHub, mas o servidor Render continuou recebendo HTTP 403 mesmo após ser alinhado ao Node 22. A origem do bloqueio na infraestrutura da fonte não é controlada pelo projeto.

A alternativa é consultar no GitHub as páginas públicas de carros, armazenar somente os metadados e pesquisar esse índice quando a consulta ao vivo falhar. O catálogo público consultado anunciou aproximadamente 18 mil entradas em mais de 1.200 páginas. Isso não é uma API oficial, e a quantidade muda enquanto novos carros são publicados.

O coletor em `scripts/sync-assettocorsamods.mjs` usa HTTP/2 com a identificação do VJ, duas requisições concorrentes e intervalo entre leituras. Segue as páginas anunciadas pela fonte, deduplica por URL, revisita os lançamentos e interrompe a coleta se uma página falhar. Não baixa arquivos de modelos.

Antes de ativar essa alternativa, falta definir a preferência entre busca exclusivamente ao vivo e resultados de um catálogo atualizado automaticamente. A ativação exigirá coleta inicial, publicação do índice, atualização recorrente, integração de fallback no servidor e informação visível de data e cobertura. Nenhum desses passos está sendo apresentado como concluído.

O índice deve manter os links e previews originais, indicar a data da captura e distinguir cobertura parcial de páginas consultadas integralmente. A busca ao vivo pode continuar sendo tentada; o bloqueio real da fonte deve permanecer explícito.
