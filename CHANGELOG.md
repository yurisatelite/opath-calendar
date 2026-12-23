# Changelog

## 0.6.0 — 23/12/2026 — Calendário em uma tela, idiomas e imagens

- Duas visões: **Ciclo** (15 dias grandes, com os títulos nos dias) e **Anel** (o ano inteiro, com os dias anotados marcados). Lunar e Solar trocam na própria janela, sem mudar a configuração do mundo.
- Clicar numa data mostra tudo daquele dia: feriados com a descrição, anotações e uma linha para anotar na hora.
- Textos longos não se empilham: o dia mostra só títulos, e cada anotação abre sozinha, em páginas.
- Cada anotação tem um idioma. Só escreve quem tem *Dialogar*; só lê quem tem *Interpretar*. Uma anotação pública noutro idioma aparece para todos, mas com título e texto embaralhados para quem não entende. As imagens continuam visíveis.
- As anotações são assinadas pelo personagem ativo. Ao trocar de personagem, as privadas do anterior ficam fechadas.
- Até 8 imagens por anotação. Arraste para o painel ou para um dia da grade, cole ou escolha.
- Editar e apagar ficam ao lado de cada anotação própria. O que é apagado vai para a lixeira e pode voltar.
- Linha do tempo, viagem no tempo e históricos do livro passaram para a engrenagem da Mestra.

Anotações existentes são mantidas e contam como escritas em Comum. O embaralhamento vale na tela: o Foundry envia os dados dos jornais a todos os clientes, então não é proteção contra quem inspeciona o navegador.

## 0.5.1 — 22/12/2026 — Botão de salvar sempre visível

- O botão **Salvar anotação** fica sempre visível enquanto você escreve. Antes ficava no fim do formulário, fora da tela.
- Clicar duas vezes em salvar não cria duas anotações.
- Com a Mestra conectada em mais de um lugar, cada anotação tem uma só cópia no jornal geral. Cópias repetidas são retiradas quando a Mestra entra; o diário de cada pessoa não muda.

## 0.5.0 — 22/12/2026 — Jornal geral do calendário

- Os registros vão para um jornal geral, **Registros do Calendário**, com uma página por registro.
- Lista de registros à esquerda, de fácil acesso para quem escreve.
- Bolinha nas datas com anotação. Todos veem que alguém anotou, mas só abrem se o registro for liberado.
- Imagens podem ser coladas ou arrastadas. As de jogadores são gravadas pela sessão da Mestra, que precisa estar conectada.

Registros existentes são mantidos e copiados para o jornal geral. As cópias soltas antigas ficam ocultas, não são apagadas. Registros privados da Mestra e da lixeira ficam fora do jornal geral. Os títulos ficam escondidos na tela, mas o Foundry envia os dados dos jornais a todos os clientes: não é proteção contra quem inspeciona o navegador.

## 0.4.2 — 18/10/2026 — Revisão visual, estações e visibilidade do tempo

- Navegação reorganizada: Calendário é a área principal, diário é uma ferramenta própria, Jornal da Queda é somente atalho externo secundário. Configurações de relógio/iluminação ficam na engrenagem da Mestra no topo direito, sem abas equivalentes.
- Faixa de Primavera/Verão/Outono/Inverno, estação atual e progresso de 1 a 120 dias, usando a contagem existente e a estação inicial configurada. Trocas das cortes e marcos não alterados; estações não são reveladas quando o tempo está oculto para jogadores.
- Publicação inclui as melhorias de interface, faixa de estações e ocultação visual do tempo. Clima diário, efeitos FXMaster e apresentação sazonal detalhada por anel continuam planejados, não implementados nesta versão.
- CSS consolidado e restrito ao módulo, sem regras duplicadas ou !important. Colunas respondem à largura da janela ApplicationV2, não apenas à tela.
- Textos longos quebram dentro dos contêineres; links e ações ocupam apenas o necessário; formulários, anexos, checkboxes e seletores são alinhados e responsivos. Painel do dia não fica preso sobre formulários longos.
- Relógio compacto usa grid interno e largura variável, permitindo recolhimento sem !important. Ações preservadas e botões com rótulos acessíveis.
- Mestra pode ocultar/revelar data e hora dos jogadores na engrenagem do topo direito ou nas configurações. Diário continua disponível sem as datas na interface; Mestra mantém visão completa. Configuração padrão preserva o comportamento atual.
- APIs novas: canSeeCampaignTime() e setPlayerTimeVisibility(boolean), esta última exclusiva da Mestra. Contrato v1 e capabilities anteriores mantidos.
- ID `quedaco-calendario`, `contractVersion: 1`. Capabilities: `calendar`, `currentDate`, `currentTime`, `advanceTime`, `daylightControl`, `campaignDiary`, `moonPhases`, `holidays`, `timelines`, `placeNotes`. Métodos anteriores listados na versão 0.4.0 permanecem disponíveis, além das duas APIs de visibilidade acima.
- Integrações opcionais preservadas: SmallTime, QUEDAÇO principal, Jornal da Queda e Explorador. Sem outros módulos: calendário, faixa de estações, relógio/iluminação nativos, diário, luas, feriados, linhas do tempo e ocultação visual continuam disponíveis.
- Ocultação é visual: não apaga datas de Journals, não bloqueia o relógio interno do Foundry e não interfere em relógios de outros módulos.
- Testes: 38 unitários/integrados, regressões de layout em temas claro/escuro e janelas de 320 a 1100px, além de interação com relógio e ocultar/revelar.

## 0.4.1 — 14/10/2026 — Arraste estável e iluminação simplificada

- Painel manual não é mais repelido por áreas vazias dos contêineres de controles. Evita obstáculos automaticamente apenas antes de uma posição manual ou depois de ↺.
- Slider e botões internos usam intervalos de 30 minutos. O painel aguarda todas as gravações pendentes antes de redesenhar, evitando o retorno ao horário anterior com latência.
- Retirado seletor de controlador. Mantidos botão de ativar/desativar por cena, aviso de SmallTime ativo e configurações de amanhecer/anoitecer/escuridão.
- 37 testes; teste de interação inclui latência artificial e arraste até a borda esquerda.
- Propostas visuais de estações e diário ainda não implementadas no módulo; aguardam aprovação. Dados e API QUEDAÇO v1 preservados.

## 0.4.0 — 14/10/2026 — Relógio nativo e interface limpa

- SmallTime deixa de ser obrigatório. Relógio nativo com sol/lua arrastável, hora do mundo, ±10 minutos e ±1 hora; jogadores somente leitura.
- Iluminação opt-in por cena, amanhecer/anoitecer graduais e limites configuráveis. Somente a Mestra ativa escreve, respeitando o bloqueio da cena. SmallTime ativo tem prioridade para evitar dois controladores.
- Painel independente com data e luas, detecção de obstáculos (incluindo Nexus), arrastar/posição local e reposicionamento automático. Recolhimento quando não há espaço livre completo.
- Filtros recolhidos, controles de hora em aba própria, histórico/viagem no tempo recolhidos e seções vazias removidas do painel do dia.
- ID `quedaco-calendario`, `contractVersion: 1`. Capabilities: `calendar`, `currentDate`, `currentTime`, `advanceTime`, `daylightControl`, `campaignDiary`, `moonPhases`, `holidays`, `timelines`, `placeNotes`.
- Métodos públicos novos: `getClockStatus`, `setClockMode`, `setDaylightConfig`, `setSceneDaylight`, `setTimeOfDay`. Métodos anteriores preservados: `open`, `getStatus`, `getCurrentDate`, `getCurrentTime`, `worldTimeToDate`, `dateToWorldTime`, `advanceTime`, `setDate`, `calibrate`, `getSmallTimeStatus`, `setSmallTimeSceneLink`, `getMoonPhases`, `getHolidays`, `lunarAge`, `getTimelines`, `switchTimeline`, `getDayRecords`, `linkJournalToDay`, `saveLocationRecord`, `listPlaceNotes`, `openRecord`.
- Integrações opcionais: SmallTime (compatibilidade), QUEDAÇO principal, Jornal da Queda e Explorador (APIs públicas). Sem qualquer outro módulo: calendário, relógio/iluminação, diário, luas, feriados e linhas do tempo continuam disponíveis.
- Implementação própria inspirada no SmallTime; sem importação de arquivos de outro módulo ou cópia integral. Nenhum documento de Jornal/Explorador foi alterado.
- 36 testes automatizados e interação em navegador com slider/iluminação, jogador, arrastar e Nexus simulado em 375px. Teste em mundo Foundry real ainda necessário.

## 0.3.3 — 14/10/2026 — Ajustes compactos de interface

- Data e luas acima do SmallTime, limitadas à largura do relógio e à tela, acompanhando seu movimento.
- Feriados indicados somente pela barra branca inferior de 3 pixels, sem fundo ou número vermelho. Contorno continua exclusivo do dia atual.
- API QUEDAÇO v1, integrações e dados da campanha preservados; sem novas capabilities ou métodos.

## 0.3.2 — 14/10/2026 — Integração QUEDAÇO concluída

- ID: `quedaco-calendario`; título `QUEDAÇO - Calendário`; `contractVersion: 1`.
- Capabilities: `calendar`, `currentDate`, `currentTime`, `advanceTime`, `daylightControl` (SmallTime ativo), `campaignDiary`, `moonPhases`, `holidays`, `timelines`, `placeNotes`. Cada uma corresponde a um método real.
- Métodos: `open`, `getStatus`, `getCurrentDate`, `getCurrentTime`, `worldTimeToDate`, `dateToWorldTime`, `advanceTime`, `setDate`, `calibrate`, `getSmallTimeStatus`, `setSmallTimeSceneLink`, `getMoonPhases`, `getHolidays`, `lunarAge`, `getTimelines`, `switchTimeline`, `getDayRecords`, `linkJournalToDay`, `saveLocationRecord`, `listPlaceNotes`, `openRecord`.
- Registro público `quedaco:register` verificado depois do ready; API e capabilities congeladas.
- Integrações opcionais reconhecidas por API: QUEDAÇO principal, Jornal da Queda (newspaper/open/getAccessibleJournals), Explorador (registros por localidade). Declaradas em relationships.modules e recommends. SmallTime permanece obrigatório na instalação.
- Sem outros QUEDAÇO: calendário, horário, diário, luas, feriados e linhas do tempo disponíveis. getStatus é leitura pura; não invoca APIs de outros módulos.
- Consultas públicas de registros retornam somente resumos autorizados. Jogadores não recebem snapshots de linhas do tempo inativas.
- Migração do ID antigo preserva diários, páginas, permissões, configurações e datas; não altera o relógio nem documentos do Jornal da Queda. Migração repetida não sobrescreve os dados novos.
- Nova consulta getCurrentTime e atualização da interface quando outra API QUEDAÇO é registrada.
- Manifesto canônico: quedaco-calendario.json. O module.json antigo permanece como pacote de transição, sem iniciar um segundo calendário.
- 31 testes passaram. Validação com servidor Foundry e jogadores reais permanece necessária após instalação/migração.

## 0.3.1

- `listPlaceNotes` devolve `dateLabel` formatado para o QUEDAÇO - Explorador.

## 0.3.0 — Protocolo de Integração QUEDAÇO

- Novo id `quedaco-calendario` (antes `opath-calendar`); pacote de transição `opath-calendar` mantido. Os dados antigos (configurações e diários) são copiados pela Mestra na primeira entrada, sem apagar os originais.
- `contractVersion`: 1. Capabilities: `calendar`, `currentDate`, `currentTime`, `advanceTime`, `daylightControl` (só com SmallTime), `campaignDiary`, `moonPhases`, `holidays`, `timelines`.
- Métodos públicos: `open`, `getStatus`, `getCurrentDate`, `getMoonPhases`, `getHolidays`, `getTimelines`, `switchTimeline`, `getDayRecords`, `linkJournalToDay`, `saveLocationRecord`, `listPlaceNotes`, `openRecord` (+ relógio: avançar/definir dia, para a Mestra).
- Integrações opcionais reconhecidas: SmallTime (obrigatório para o relógio), QUEDAÇO - Jornal da Queda (via `getAccessibleJournals`), QUEDAÇO - Explorador (notas com local por `saveLocationRecord`/`listPlaceNotes`).
- Sem outros módulos: calendário, luas, feriados, diário e linhas do tempo continuam funcionando.
- Hooks: `quedaco:register`, `quedaco-calendario:ready`, `quedaco-calendario:dateChanged`.

## 0.2.2 — 13/10/2026

- Contorno reservado ao dia atual; seleção e hover não acrescentam contorno.
- Barra inferior dos feriados branca, mantendo a espessura de 3 pixels.
- Indicador compacto ao lado do SmallTime, sem ocupar a faixa superior do FA Nexus.
- Nome do dia e número explícito na data compacta; posição acompanha movimento do relógio e redimensionamento.

## 0.2.1 — 13/10/2026

- Luas redesenhadas em SVG, com diâmetro igual em todas as fases, independentemente da fonte.
- Miniaturas de Lápis e Varmah na barra de data junto ao SmallTime, atualizadas com o dia atual.
- Nome e fase de cada lua disponíveis no tooltip; ausência representada por contorno pontilhado.
- Conferência visual e teste de atualização das miniaturas; inclusão do SVG no pacote.

## 0.2.0 — 13/10/2026

- Nome atualizado para QUEDAÇO - Calendário, com ID e manifesto preservados.
- Aba Meu diário: registros individuais por data, localidade, clima, texto e imagem.
- Journals/páginas/Items anexados por arraste ou UUID e integração com edições acessíveis do Jornal da Queda.
- Publicação, compartilhamento com jogadores escolhidos e despublicação sem apagar originais.
- Papel nos dias com registros, títulos clicáveis na caixa à direita e leitura coletiva da edição do dia.
- Luas maiores, feriados destacados/clicáveis e notificação só para a Mestra na mudança do dia.
- Lixeira com duas confirmações, restauração e bloqueio de exclusão direta de diários gerenciados.
- Linhas do tempo para missões no passado e retorno ao instante guardado da campanha principal.
- Treze históricos do livro, privados à Mestra, com precisão de Anel quando o dia é desconhecido.
- Migração dos registros 0.1.0 preservando os Journals originais.
- Vinte e quatro testes automatizados e conferência visual das telas lunar, solar e diário.

Conferência real de publicação/revogação multijogador e iluminação ainda pendente.

## 0.1.0 — 13/10/2026

- Primeira versão alfa para Foundry 13, com SmallTime como dependência.
- Calendários lunar/solar, ciclos de 15 dias, duas luas e estações de 120 dias.
- Dezessete eventos oficiais e cadastro de registros com permissões de diário.
- Relógio compartilhado com SmallTime e vínculo de iluminação por cena.
- Calibração de data sem alterar a hora; API e 13 testes automatizados.
- Canal de instalação e atualização pelo manifesto hospedado no GitHub.

Validação completa de cena e multijogador ainda pendente.
