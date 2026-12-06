# Fichas — serviços HTTP

Legenda: **L** leitura completa; **G** grafo de `require`; **T** teste executado. IDs A-xx em [achados.md](achados.md).

---

## `src/services/httpServer.js` (495 linhas)

- **Finalidade:** servidor HTTP local, só em `127.0.0.1`. Atende a saúde da aplicação, o encerramento, o RPC da interface e os arquivos estáticos de `ui/`. Também abre a janela do navegador.
- **Quem chama:** `server.js` (G).
- **Grava em disco:** `data/server.pid`.

| Linhas | O que o trecho faz | Como foi verificado | Problema encontrado |
|---|---|---|---|
| 1-52 | Comentário, imports, pastas globais e token de sessão. | L | — |
| 55-94 | Limite de 8 MB por RPC. Concessão de 120 s por página aberta; quando a última página fecha, a aplicação encerra após 3,5 s. | L, T `shutdownLifecycle` | — |
| 99-140 | Cabeçalhos CSP e anti-frame; responde 503 durante o encerramento. Preflight só para `/api/rpc`, com Host e Origin validados. | L, T `http_rpc_security`, `frontendPolicy` | — |
| 145-179 | Saúde/ping: exige Host e Origin locais (sem token) e devolve o token da sessão; o ping renova a concessão da página. | L | O token vai para quem passa na checagem de Host/Origin; um processo local sem `Origin` também o recebe. É o desenho atual: processos locais são confiáveis. Sem defeito. |
| 181-224 | Encerramento: só por POST e com token; `/api/shutdown` encerra na hora; fechar uma página espera a concessão; F5 cancela o encerramento. | L, T `shutdownHttp` | — |
| 229-357 | RPC: POST, token, limite de tamanho, JSON, método próprio do objeto `handlers`, contagem da operação no coordenador de encerramento. Envelope `{ok:true,data}` ou o `{ok:false,…}` do handler, com HTTP 400. | L, T `rpcHonesty` | — |
| 362-403 | Estáticos pela política `staticAssetPolicy` (contenção de caminho e extensões permitidas). | L, T `frontendPolicy` | — |
| 414-449 | `tryListen`: grava o PID; porta ocupada encerra a aplicação, sem trocar de porta. | L | — |
| 451-495 | Abre Chrome ou Edge em modo app com perfil próprio; sem eles, `cmd /c start`; exports. | L | — |
