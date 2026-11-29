
const API_URL = "https://api.tvmaze.com";
const API_TRADUCAO_URL = "https://api.mymemory.translated.net/get";

const SERIES_POR_PAGINA = 8;
const TEMPO_LIMITE = 12000;
const TEMPO_LIMITE_IMAGEM = 8000;

const IDIOMAS_TRADUCAO = "en|pt-BR";
const LIMITE_BYTES_TRADUCAO = 450;
const LIMITE_DIARIO_TRADUCAO = 4500;



const formulario = document.querySelector("#form-pesquisa");
const campoPesquisa = document.querySelector("#pesquisa");
const botaoPesquisar = document.querySelector("#botao-pesquisar");

const mensagem = document.querySelector("#mensagem");
const listaSeries = document.querySelector("#lista-series");

const ordenacao = document.querySelector("#ordenacao");

const paginacao = document.querySelector("#paginacao");
const paginaAnterior = document.querySelector("#pagina-anterior");
const proximaPagina = document.querySelector("#proxima-pagina");
const paginaAtual = document.querySelector("#pagina-atual");

const secaoDetalhes = document.querySelector("#secao-detalhes");
const nomeSerie = document.querySelector("#nome-serie");
const informacoesSerie = document.querySelector("#informacoes-serie");

const filtroTemporada = document.querySelector("#filtro-temporada");
const listaEpisodios = document.querySelector("#lista-episodios");
const mensagemEpisodios = document.querySelector("#mensagem-episodios");
const botaoMaisEpisodios = document.querySelector("#botao-mais-episodios");

const listaElenco = document.querySelector("#lista-elenco");
const mensagemElenco = document.querySelector("#mensagem-elenco");

const voltarResultados = document.querySelector("#voltar-resultados");

const listaFavoritos = document.querySelector("#lista-favoritos");
const mensagemFavoritos = document.querySelector("#mensagem-favoritos");

const listaHistorico = document.querySelector("#lista-historico");
const mensagemHistorico = document.querySelector("#mensagem-historico");
const limparHistorico = document.querySelector("#limpar-historico");



let seriesEncontradas = [];
let serieSelecionada = null;

let pagina = 1;
let totalPaginas = 1;
let termoAtual = "";

let episodiosEncontrados = [];
let elencoEncontrado = [];

let episodiosVisiveis = 8;

let buscaAtual = 0;
let detalheAtual = 0;

let favoritos = carregarDados("seriesExplorerFavoritos");
let historico = carregarDados("seriesExplorerHistorico");

let cacheTraducoes = carregarObjeto("seriesExplorerTraducoes");

let usoTraducao = carregarObjeto("seriesExplorerUsoTraducao");

let filaTraducoes = Promise.resolve();



function carregarDados(chave) {
    try {
        const dados = JSON.parse(localStorage.getItem(chave));

        return Array.isArray(dados) ? dados : [];

    } catch (erro) {
        console.error("Erro ao carregar dados:", erro);
        return [];
    }
}

function salvarDados(chave, dados) {
    try {
        localStorage.setItem(chave, JSON.stringify(dados));

    } catch (erro) {
        console.error("Erro ao salvar dados:", erro);
    }
}

function carregarObjeto(chave) {
    try {
        const dados = JSON.parse(localStorage.getItem(chave));

        if (
            dados &&
            typeof dados === "object" &&
            !Array.isArray(dados)
        ) {
            return dados;
        }

        return {};

    } catch (erro) {
        console.error("Erro ao carregar objeto:", erro);
        return {};
    }
}



function esperar(tempo) {
    return new Promise(resolve => setTimeout(resolve, tempo));
}



async function consultarAPI(url) {
    for (let tentativa = 0; tentativa < 2; tentativa++) {
        const controlador = new AbortController();

        let temporizador;

        try {
            temporizador = setTimeout(() => {
                controlador.abort();
            }, TEMPO_LIMITE);

            const resposta = await fetch(url, {
                signal: controlador.signal
            });

            if (
                resposta.status === 429 &&
                tentativa === 0
            ) {
                const segundos = Number(
                    resposta.headers.get("Retry-After")
                );

                const tempoEspera =
                    Number.isFinite(segundos) && segundos > 0
                        ? Math.max(2000, segundos * 1000)
                        : 3000;

                await esperar(tempoEspera);
                continue;
            }

            if (resposta.status === 404) {
                throw new Error("Informação não encontrada.");
            }

            if (!resposta.ok) {
                throw new Error(`Erro HTTP ${resposta.status}`);
            }

            return await resposta.json();

        } catch (erro) {
            if (erro.name === "AbortError") {
                if (tentativa === 0) {
                    continue;
                }

                throw new Error(
                    "A TVmaze demorou demais para responder."
                );
            }

            if (
                tentativa === 0 &&
                erro instanceof TypeError
            ) {
                await esperar(1500);
                continue;
            }

            throw erro;

        } finally {
            clearTimeout(temporizador);
        }
    }

    throw new Error("Não foi possível consultar a TVmaze.");
}



function obterUsoTraducao() {
    const hoje = new Date().toISOString().slice(0, 10);

    if (usoTraducao.data !== hoje) {
        usoTraducao = {
            data: hoje,
            caracteres: 0
        };

        salvarDados(
            "seriesExplorerUsoTraducao",
            usoTraducao
        );
    }

    return usoTraducao;
}



function contarCaracteres(texto) {
    return Array.from(texto).length;
}


function contarBytes(texto) {
    return new TextEncoder().encode(texto).length;
}



function dividirTexto(texto) {
    const palavras = String(texto)
        .replace(/\s+/g, " ")
        .trim()
        .split(" ")
        .filter(Boolean);

    const partes = [];

    let parteAtual = "";

    function adicionarPalavra(palavra) {
        if (contarBytes(palavra) > LIMITE_BYTES_TRADUCAO) {
            const caracteres = Array.from(palavra);

            let pedaco = "";

            for (const caractere of caracteres) {
                if (
                    contarBytes(pedaco + caractere) >
                    LIMITE_BYTES_TRADUCAO
                ) {
                    partes.push(pedaco);
                    pedaco = caractere;
                } else {
                    pedaco += caractere;
                }
            }

            if (pedaco) {
                partes.push(pedaco);
            }

            return;
        }

        const novaParte = parteAtual
            ? `${parteAtual} ${palavra}`
            : palavra;

        if (
            contarBytes(novaParte) >
            LIMITE_BYTES_TRADUCAO
        ) {
            partes.push(parteAtual);
            parteAtual = palavra;

        } else {
            parteAtual = novaParte;
        }
    }

    palavras.forEach(adicionarPalavra);

    if (parteAtual) {
        partes.push(parteAtual);
    }

    return partes;
}



function decodificarTexto(texto) {
    const elemento = document.createElement("textarea");

    elemento.innerHTML = texto;

    return elemento.value;
}



function consultarTraducao(texto) {
    const tarefa = filaTraducoes.then(async () => {

        

        const uso = obterUsoTraducao();

        const quantidade = contarCaracteres(texto);

        if (
            uso.caracteres + quantidade >
            LIMITE_DIARIO_TRADUCAO
        ) {
            throw new Error(
                "Limite diário de tradução atingido."
            );
        }

        

        await esperar(300);

        

        const parametros = new URLSearchParams({
            q: texto,
            langpair: IDIOMAS_TRADUCAO
        });

        const url =
            `${API_TRADUCAO_URL}?${parametros}`;

        const controlador = new AbortController();

        const temporizador = setTimeout(() => {
            controlador.abort();
        }, TEMPO_LIMITE);

        try {
            

            const resposta = await fetch(url, {
                signal: controlador.signal,
                headers: {
                    Accept: "application/json"
                }
            });

            if (!resposta.ok) {
                throw new Error(
                    `Erro na tradução: HTTP ${resposta.status}`
                );
            }

            const dados = await resposta.json();

            if (
                dados.responseStatus &&
                Number(dados.responseStatus) !== 200
            ) {
                throw new Error(
                    dados.responseDetails ||
                    "Não foi possível traduzir."
                );
            }

            const traducao =
                dados.responseData?.translatedText;

            if (!traducao) {
                throw new Error(
                    "A tradução não retornou um texto válido."
                );
            }

            

            uso.caracteres += quantidade;

            salvarDados(
                "seriesExplorerUsoTraducao",
                uso
            );

            return decodificarTexto(traducao);

        } catch (erro) {
            if (erro.name === "AbortError") {
                throw new Error(
                    "A tradução demorou demais para responder."
                );
            }

            throw erro;

        } finally {
            clearTimeout(temporizador);
        }
    });

    filaTraducoes = tarefa.catch(() => {});

    return tarefa;
}



async function traduzirTexto(textoOriginal) {
    const texto = String(textoOriginal || "").trim();

    if (!texto) {
        return "";
    }

   

    if (cacheTraducoes[texto]) {
        return cacheTraducoes[texto];
    }

    

    const partes = dividirTexto(texto);

    const partesTraduzidas = [];

    try {
        for (const parte of partes) {

           

            if (cacheTraducoes[parte]) {
                partesTraduzidas.push(cacheTraducoes[parte]);
                continue;
            }

           

            const traducao = await consultarTraducao(parte);

            cacheTraducoes[parte] = traducao;

            salvarDados(
                "seriesExplorerTraducoes",
                cacheTraducoes
            );

            partesTraduzidas.push(traducao);
        }

        

        const resultado = partesTraduzidas.join(" ");

       

        cacheTraducoes[texto] = resultado;

        salvarDados(
            "seriesExplorerTraducoes",
            cacheTraducoes
        );

        return resultado;

    } catch (erro) {
        console.warn("Não foi possível traduzir:", erro);

        throw erro;
    }
}



async function traduzirElemento(elemento, textoOriginal) {
    if (!elemento || !textoOriginal) {
        return;
    }

    elemento.textContent = "Traduzindo para português...";

    elemento.title = "";

    try {
        const traducao = await traduzirTexto(textoOriginal);

       

        if (!elemento.isConnected) {
            return;
        }

        elemento.textContent = traducao;

    } catch (erro) {
        if (!elemento.isConnected) {
            return;
        }

        

        elemento.textContent = textoOriginal;

        elemento.title =
            "Não foi possível traduzir este texto. Exibindo o original.";

        console.warn(
            "Texto exibido no idioma original:",
            erro.message
        );
    }
}

I

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[caractere]);
}



function limparResumo(html) {
    if (!html) {
        return "";
    }

    const documento = new DOMParser().parseFromString(
        html,
        "text/html"
    );

    return documento.body.textContent.trim();
}



function obterAvaliacao(serie) {
    const nota = serie.rating?.average;

    if (nota === null || nota === undefined) {
        return "Sem avaliação";
    }

    return `★ ${Number(nota).toFixed(1)}/10`;
}



function obterAno(serie) {
    if (!serie.premiered) {
        return "Ano não informado";
    }

    return serie.premiered.substring(0, 4);
}


function obterGeneros(serie) {
    if (!serie.genres || serie.genres.length === 0) {
        return "Gênero não informado";
    }

    return serie.genres.join(" • ");
}



function obterCanal(serie) {
    return serie.network?.name ||
        serie.webChannel?.name ||
        "Canal não informado";
}



function obterIniciais(nome) {
    return String(nome || "?")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(parte => parte.charAt(0).toUpperCase())
        .join("");
}



function adicionarImagem(
    container,
    url,
    textoAlternativo,
    classeImagem,
    textoPlaceholder
) {
    container.style.position = "relative";
    container.style.overflow = "hidden";

    const placeholder = document.createElement("div");

    placeholder.className =
        textoPlaceholder.className || "poster-placeholder";

    placeholder.textContent =
        textoPlaceholder.texto || "Imagem não disponível";

    placeholder.style.position = "absolute";
    placeholder.style.inset = "0";
    placeholder.style.display = "flex";
    placeholder.style.alignItems = "center";
    placeholder.style.justifyContent = "center";
    placeholder.style.textAlign = "center";
    placeholder.style.zIndex = "1";

    container.appendChild(placeholder);

    if (!url) {
        return;
    }

    let endereco;

    try {
        const enderecoURL = new URL(url);

        if (
            enderecoURL.protocol !== "https:" &&
            enderecoURL.protocol !== "http:"
        ) {
            return;
        }

        enderecoURL.protocol = "https:";

        endereco = enderecoURL.href;

    } catch (erro) {
        console.warn("Endereço de imagem inválido:", url);
        return;
    }

    const imagem = document.createElement("img");

    imagem.alt = textoAlternativo;
    imagem.decoding = "async";
    imagem.loading = "eager";

    if (classeImagem) {
        imagem.className = classeImagem;
    }

    imagem.style.position = "absolute";
    imagem.style.inset = "0";
    imagem.style.width = "100%";
    imagem.style.height = "100%";
    imagem.style.objectFit = "cover";
    imagem.style.opacity = "0";
    imagem.style.transition = "opacity 0.3s ease";
    imagem.style.zIndex = "2";

    let finalizado = false;

    const temporizador = setTimeout(() => {
        finalizar(false);
    }, TEMPO_LIMITE_IMAGEM);

    function finalizar(sucesso) {
        if (finalizado) {
            return;
        }

        finalizado = true;

        clearTimeout(temporizador);

        imagem.onload = null;
        imagem.onerror = null;

        if (sucesso) {
            imagem.style.opacity = "1";
            placeholder.hidden = true;

        } else {
            imagem.remove();
            placeholder.hidden = false;
        }
    }

    imagem.onload = () => finalizar(true);

    imagem.onerror = () => finalizar(false);

    container.appendChild(imagem);

    imagem.src = endereco;
}



function criarCartaoSerie(serie) {
    const cartao = document.createElement("article");

    cartao.className = "serie-card";

    const estaFavorita = favoritos.some(
        item => item.id === serie.id
    );

    const poster = document.createElement("div");

    poster.className = "poster";

    adicionarImagem(
        poster,
        serie.image?.medium || serie.image?.original,
        `Pôster de ${serie.name}`,
        "",
        {
            texto: "SEM PÔSTER",
            className: "poster-placeholder"
        }
    );

    const titulo = document.createElement("h3");

    titulo.textContent = serie.name;

    const informacoes = document.createElement("p");

    informacoes.className = "serie-meta";

    informacoes.innerHTML = `
        ${escaparHTML(obterAno(serie))}
        <br>
        ${escaparHTML(serie.status || "Status não informado")}
        <br>
        ${escaparHTML(obterGeneros(serie))}
        <br>
        <span class="avaliacao">
            ${escaparHTML(obterAvaliacao(serie))}
        </span>
    `;

    const acoes = document.createElement("div");

    acoes.className = "serie-acoes";

    const botaoDetalhes = document.createElement("button");

    botaoDetalhes.type = "button";
    botaoDetalhes.textContent = "Detalhes";

    botaoDetalhes.addEventListener("click", () => {
        abrirSerie(serie);
    });

    const botaoFavorito = document.createElement("button");

    botaoFavorito.type = "button";

    botaoFavorito.className = estaFavorita
        ? "favorito-ativo"
        : "";

    botaoFavorito.textContent = estaFavorita
        ? "♥ Salva"
        : "♡ Favoritar";

    botaoFavorito.addEventListener("click", () => {
        alternarFavorito(serie);
    });

    acoes.appendChild(botaoDetalhes);
    acoes.appendChild(botaoFavorito);

    cartao.appendChild(poster);
    cartao.appendChild(titulo);
    cartao.appendChild(informacoes);
    cartao.appendChild(acoes);

    return cartao;
}



async function pesquisarSeries(termo, novaPesquisa = true) {
    const idBusca = ++buscaAtual;

    if (novaPesquisa) {
        termoAtual = termo;
        pagina = 1;
        seriesEncontradas = [];

        listaSeries.innerHTML = "";

        secaoDetalhes.hidden = true;

        adicionarHistorico(termo);
    }

    mensagem.textContent = "Carregando séries...";

    listaSeries.innerHTML = "";

    paginacao.hidden = true;

    botaoPesquisar.disabled = true;

    botaoPesquisar.textContent = "Pesquisando...";

    paginaAnterior.disabled = true;

    proximaPagina.disabled = true;

    try {
        const parametros = new URLSearchParams({
            q: termoAtual
        });

        const dados = await consultarAPI(
            `${API_URL}/search/shows?${parametros}`
        );

        if (idBusca !== buscaAtual) {
            return;
        }

        seriesEncontradas = dados.map(resultado => ({
            ...resultado.show,
            score: resultado.score
        }));

        if (seriesEncontradas.length === 0) {
            mensagem.textContent =
                "Nenhuma série encontrada. Tente outra pesquisa.";

            return;
        }

        totalPaginas = Math.ceil(
            seriesEncontradas.length / SERIES_POR_PAGINA
        );

        mensagem.textContent =
            `${seriesEncontradas.length} série(s) encontrada(s).`;

        renderizarSeries();

    } catch (erro) {
        if (idBusca !== buscaAtual) {
            return;
        }

        console.error("Erro na pesquisa:", erro);

        mensagem.textContent =
            `Não foi possível pesquisar: ${erro.message}`;

    } finally {
        if (idBusca === buscaAtual) {
            botaoPesquisar.disabled = false;

            botaoPesquisar.textContent = "Pesquisar";
        }
    }
}



function renderizarSeries() {
    listaSeries.innerHTML = "";

    let lista = [...seriesEncontradas];

    if (ordenacao.value === "nome") {
        lista.sort((a, b) =>
            a.name.localeCompare(b.name)
        );
    }

    if (ordenacao.value === "avaliacao") {
        lista.sort((a, b) =>
            (b.rating?.average || 0) -
            (a.rating?.average || 0)
        );
    }

    if (ordenacao.value === "ano") {
        lista.sort((a, b) =>
            (b.premiered || "").localeCompare(a.premiered || "")
        );
    }

    const inicio = (pagina - 1) * SERIES_POR_PAGINA;

    const seriesPagina = lista.slice(
        inicio,
        inicio + SERIES_POR_PAGINA
    );

    seriesPagina.forEach(serie => {
        listaSeries.appendChild(
            criarCartaoSerie(serie)
        );
    });

    totalPaginas = Math.max(
        1,
        Math.ceil(lista.length / SERIES_POR_PAGINA)
    );

    paginacao.hidden = totalPaginas <= 1;

    paginaAtual.textContent =
        `Página ${pagina} de ${totalPaginas}`;

    paginaAnterior.disabled = pagina === 1;

    proximaPagina.disabled = pagina >= totalPaginas;
}



function criarPosterDetalhes(serie) {
    const poster = document.createElement("div");

    poster.className = "poster-detalhe";

    adicionarImagem(
        poster,
        serie.image?.original || serie.image?.medium,
        `Pôster de ${serie.name}`,
        "",
        {
            texto: "SEM PÔSTER",
            className: "poster-detalhe-placeholder"
        }
    );

    return poster;
}



function renderizarInformacoesSerie(serie) {
    informacoesSerie.innerHTML = "";

    const layout = document.createElement("div");

    layout.className = "detalhes-layout";

    const poster = criarPosterDetalhes(serie);

    const texto = document.createElement("div");

    texto.className = "texto-detalhes";

    const resumoOriginal = limparResumo(serie.summary);

    const resumo = resumoOriginal ||
        "Sinopse não disponível.";

    texto.innerHTML = `
        <h3>${escaparHTML(serie.name)}</h3>

        <p>
            <strong>Gêneros:</strong>
            ${escaparHTML(obterGeneros(serie))}
        </p>

        <p>
            <strong>Status:</strong>
            ${escaparHTML(serie.status || "Não informado")}
        </p>

        <p>
            <strong>Estreia:</strong>
            ${escaparHTML(serie.premiered || "Não informada")}
        </p>

        <p>
            <strong>Encerramento:</strong>
            ${escaparHTML(serie.ended || "Em exibição ou não informado")}
        </p>

        <p>
            <strong>Canal:</strong>
            ${escaparHTML(obterCanal(serie))}
        </p>

        <p>
            <strong>Duração:</strong>
            ${serie.runtime
                ? `${escaparHTML(serie.runtime)} minutos`
                : "Não informada"}
        </p>

        <p>
            <strong>Avaliação:</strong>
            <span class="avaliacao">
                ${escaparHTML(obterAvaliacao(serie))}
            </span>
        </p>

        <p class="resumo-serie">
            <strong>Sinopse:</strong><br>
            <span class="texto-traduzido"></span>
        </p>

        ${serie.officialSite
            ? `<a class="link-oficial" href="${escaparHTML(serie.officialSite)}" target="_blank" rel="noopener noreferrer">Visitar site oficial</a>`
            : ""}
    `;

    layout.appendChild(poster);

    layout.appendChild(texto);

    informacoesSerie.appendChild(layout);

    const elementoResumo = texto.querySelector(
        ".texto-traduzido"
    );

    if (resumoOriginal) {
        traduzirElemento(
            elementoResumo,
            resumoOriginal
        );

    } else {
        elementoResumo.textContent = resumo;
    }
}



async function abrirSerie(serie) {
    serieSelecionada = serie;

    const idDetalhe = ++detalheAtual;

    secaoDetalhes.hidden = false;

    nomeSerie.textContent = serie.name;

    informacoesSerie.innerHTML = "";

    listaEpisodios.innerHTML = "";

    listaElenco.innerHTML = "";

    mensagemEpisodios.textContent =
        "Carregando episódios...";

    mensagemElenco.textContent =
        "Carregando elenco...";

    filtroTemporada.hidden = true;

    botaoMaisEpisodios.hidden = true;

    secaoDetalhes.scrollIntoView({
        behavior: "smooth"
    });

    try {
        const parametros = new URLSearchParams();

        parametros.append("embed[]", "episodes");

        parametros.append("embed[]", "cast");

        const dados = await consultarAPI(
            `${API_URL}/shows/${serie.id}?${parametros}`
        );

        if (idDetalhe !== detalheAtual) {
            return;
        }

        serieSelecionada = dados;

        renderizarInformacoesSerie(dados);

        episodiosEncontrados =
            dados._embedded?.episodes || [];

        elencoEncontrado =
            dados._embedded?.cast || [];

        episodiosVisiveis = 8;

        renderizarFiltroTemporadas();

        renderizarEpisodios();

        renderizarElenco();

    } catch (erro) {
        if (idDetalhe !== detalheAtual) {
            return;
        }

        console.error("Erro ao abrir série:", erro);

        mensagemEpisodios.textContent =
            `Não foi possível carregar os detalhes: ${erro.message}`;

        mensagemElenco.textContent =
            "Não foi possível carregar o elenco.";
    }
}



function renderizarFiltroTemporadas() {
    filtroTemporada.innerHTML = `
        <option value="todas">Todas as temporadas</option>
    `;

    const temporadas = [
        ...new Set(
            episodiosEncontrados
                .map(episodio => episodio.season)
                .filter(temporada => temporada !== null)
        )
    ].sort((a, b) => a - b);

    temporadas.forEach(temporada => {
        const opcao = document.createElement("option");

        opcao.value = temporada;

        opcao.textContent = temporada === 0
            ? "Especiais"
            : `Temporada ${temporada}`;

        filtroTemporada.appendChild(opcao);
    });

    filtroTemporada.hidden = temporadas.length <= 1;
}



function criarCartaoEpisodio(episodio) {
    const cartao = document.createElement("article");

    cartao.className = "episodio-card";

    const imagem = document.createElement("div");

    imagem.className = "episodio-imagem";

    adicionarImagem(
        imagem,
        episodio.image?.medium,
        `Imagem do episódio ${episodio.name}`,
        "",
        {
            texto: "Imagem indisponível",
            className: "episodio-placeholder"
        }
    );

    const titulo = document.createElement("h3");

    titulo.textContent =
        episodio.name || "Episódio sem título";

    const numero = document.createElement("p");

    numero.textContent =
        `Temporada ${episodio.season ?? "?"} • Episódio ${episodio.number ?? "Especial"}`;

    const data = document.createElement("p");

    data.textContent = episodio.airdate
        ? `Exibição: ${episodio.airdate}`
        : "Data não informada";

    const resumo = document.createElement("p");

    resumo.className = "episodio-resumo";

    const resumoOriginal = limparResumo(episodio.summary);

    const textoResumo = document.createElement("span");

    textoResumo.className = "texto-traduzido";

    resumo.appendChild(textoResumo);

    if (resumoOriginal) {
        traduzirElemento(
            textoResumo,
            resumoOriginal
        );

    } else {
        textoResumo.textContent =
            "Descrição não disponível.";
    }

    cartao.appendChild(imagem);

    cartao.appendChild(titulo);

    cartao.appendChild(numero);

    cartao.appendChild(data);

    cartao.appendChild(resumo);

    return cartao;
}



function renderizarEpisodios() {
    listaEpisodios.innerHTML = "";

    let episodios = [...episodiosEncontrados];

    const temporada = filtroTemporada.value;

    if (temporada !== "todas") {
        episodios = episodios.filter(
            episodio => String(episodio.season) === temporada
        );
    }

    if (episodios.length === 0) {
        mensagemEpisodios.textContent =
            "Nenhum episódio encontrado para esta temporada.";

        botaoMaisEpisodios.hidden = true;

        return;
    }

    mensagemEpisodios.textContent =
        `${episodios.length} episódio(s) encontrado(s).`;

    const visiveis = episodios.slice(
        0,
        episodiosVisiveis
    );

    visiveis.forEach(episodio => {
        listaEpisodios.appendChild(
            criarCartaoEpisodio(episodio)
        );
    });

    botaoMaisEpisodios.hidden =
        episodiosVisiveis >= episodios.length;
}



function criarCartaoElenco(item) {
    const pessoa = item.person;

    const personagem = item.character;

    const cartao = document.createElement("article");

    cartao.className = "elenco-card";

    const foto = document.createElement("div");

    foto.className = "elenco-foto";

    adicionarImagem(
        foto,
        pessoa.image?.medium,
        `Foto de ${pessoa.name}`,
        "",
        {
            texto: obterIniciais(pessoa.name),
            className: "elenco-placeholder"
        }
    );

    const info = document.createElement("div");

    info.className = "elenco-info";

    info.innerHTML = `
        <h3>${escaparHTML(pessoa.name || "Nome não informado")}</h3>

        <p>
            ${escaparHTML(personagem?.name || "Personagem não informado")}
        </p>
    `;

    cartao.appendChild(foto);

    cartao.appendChild(info);

    return cartao;
}



function renderizarElenco() {
    listaElenco.innerHTML = "";

    if (elencoEncontrado.length === 0) {
        mensagemElenco.textContent =
            "Nenhuma informação sobre o elenco foi encontrada.";

        return;
    }

    mensagemElenco.textContent =
        `${elencoEncontrado.length} integrante(s) encontrado(s).`;

    elencoEncontrado.slice(0, 12).forEach(item => {
        listaElenco.appendChild(
            criarCartaoElenco(item)
        );
    });
}



function alternarFavorito(serie) {
    const indice = favoritos.findIndex(
        item => item.id === serie.id
    );

    if (indice >= 0) {
        favoritos.splice(indice, 1);

    } else {
        favoritos.push({
            id: serie.id,
            name: serie.name,
            image: serie.image || null,
            genres: serie.genres || [],
            status: serie.status || "",
            premiered: serie.premiered || "",
            rating: serie.rating || null,
            network: serie.network || null,
            webChannel: serie.webChannel || null,
            runtime: serie.runtime || null,
            summary: serie.summary || "",
            officialSite: serie.officialSite || ""
        });
    }

    salvarDados(
        "seriesExplorerFavoritos",
        favoritos
    );

    renderizarFavoritos();

    renderizarSeries();
}

function renderizarFavoritos() {
    listaFavoritos.innerHTML = "";

    mensagemFavoritos.hidden =
        favoritos.length > 0;

    favoritos.forEach(serie => {
        listaFavoritos.appendChild(
            criarCartaoSerie(serie)
        );
    });
}



function adicionarHistorico(termo) {
    historico = historico.filter(
        item => item.toLowerCase() !== termo.toLowerCase()
    );

    historico.unshift(termo);

    historico = historico.slice(0, 8);

    salvarDados(
        "seriesExplorerHistorico",
        historico
    );

    renderizarHistorico();
}

function renderizarHistorico() {
    listaHistorico.innerHTML = "";

    mensagemHistorico.hidden =
        historico.length > 0;

    historico.forEach(termo => {
        const botao = document.createElement("button");

        botao.type = "button";

        botao.className = "item-historico";

        botao.textContent = termo;

        botao.addEventListener("click", () => {
            campoPesquisa.value = termo;

            pesquisarSeries(termo);

            document.querySelector("#buscar")
                .scrollIntoView({
                    behavior: "smooth"
                });
        });

        listaHistorico.appendChild(botao);
    });
}



formulario.addEventListener("submit", evento => {
    evento.preventDefault();

    const termo = campoPesquisa.value.trim();

    if (!termo) {
        mensagem.textContent =
            "Digite o nome de uma série.";

        return;
    }

    pesquisarSeries(termo);
});

ordenacao.addEventListener("change", () => {
    pagina = 1;

    renderizarSeries();
});

paginaAnterior.addEventListener("click", () => {
    if (pagina > 1) {
        pagina--;

        renderizarSeries();

        document.querySelector("#secao-resultados")
            .scrollIntoView({
                behavior: "smooth"
            });
    }
});

proximaPagina.addEventListener("click", () => {
    if (pagina < totalPaginas) {
        pagina++;

        renderizarSeries();

        document.querySelector("#secao-resultados")
            .scrollIntoView({
                behavior: "smooth"
            });
    }
});

filtroTemporada.addEventListener("change", () => {
    episodiosVisiveis = 8;

    renderizarEpisodios();
});

botaoMaisEpisodios.addEventListener("click", () => {
    episodiosVisiveis += 8;

    renderizarEpisodios();
});

voltarResultados.addEventListener("click", () => {
    detalheAtual++;

    secaoDetalhes.hidden = true;

    document.querySelector("#secao-resultados")
        .scrollIntoView({
            behavior: "smooth"
        });
});

limparHistorico.addEventListener("click", () => {
    historico = [];

    salvarDados(
        "seriesExplorerHistorico",
        historico
    );

    renderizarHistorico();
});



renderizarFavoritos();

renderizarHistorico();
