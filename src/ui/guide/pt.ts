import type { GuideText } from "./types";

const pt: GuideText = {
  folder: [
    {
      title: "Do que precisa",
      body: [
        {
          p: "Isto liga o seu grupo através de uma pasta na nuvem, como o Google Drive. As personagens dos jogadores passam a aparecer sozinhas na sua campanha, e eles recebem as suas alterações às regras sem precisar de enviar nada.",
        },
        {
          ul: [
            "Cerca de **5 minutos**.",
            "**Google Drive**, **Dropbox** ou **OneDrive**, com a aplicação instalada neste computador (a aplicação que põe os ficheiros da nuvem numa pasta normal).",
            "**Chrome** ou **Edge**, ou a aplicação Weaver para computador. O Firefox e o Safari não abrem pastas: se alguém do grupo os usa, volte atrás e escolha a outra opção.",
          ],
        },
        { tip: "Não sabe se a aplicação está instalada? Procure uma pasta Google Drive, Dropbox ou OneDrive no explorador de ficheiros. Se estiver lá, está pronto." },
      ],
    },
    {
      title: "Crie uma pasta e partilhe-a",
      body: [
        { p: "Crie uma pasta nova e vazia só para esta campanha e partilhe-a com os jogadores. Escolha o seu serviço:" },
        {
          services: {
            gdrive: [
              "Vá a **drive.google.com**.",
              "Clique em **Novo** e depois **Nova pasta**. Dê-lhe o nome da campanha e clique em **Criar**.",
              "Clique com o botão direito na pasta e escolha **Partilhar**.",
              "Escreva o email de cada jogador. Ao lado do nome, confirme que diz **Editor**. Clique em **Enviar**.",
              "Diga aos jogadores: abram **Partilhado comigo**, cliquem com o botão direito na pasta, escolham **Organizar > Adicionar atalho** e depois **O meu disco**. Sem este passo a pasta não aparece no computador deles.",
            ],
            dropbox: [
              "Abra a pasta Dropbox no computador (ou **dropbox.com**).",
              "Crie uma pasta nova com o nome da campanha.",
              "Clique com o botão direito na pasta e escolha **Partilhar**.",
              "Escreva o email de cada jogador, escolha **Pode editar** e clique em **Partilhar**.",
              "Os jogadores aceitam o convite por email. A pasta aparece então na Dropbox deles.",
            ],
            onedrive: [
              "Abra **onedrive.live.com** (ou a pasta OneDrive no computador).",
              "Clique em **Novo > Pasta** e dê-lhe o nome da campanha.",
              "Selecione a pasta e clique em **Partilhar**.",
              "Escolha **Pode editar**, escreva o email de cada jogador e clique em **Enviar**.",
              "Diga aos jogadores: abram **Partilhado**, selecionem a pasta e escolham **Adicionar atalho a Os meus ficheiros**. Sem este passo a pasta não aparece no computador deles.",
            ],
          },
        },
        { tip: "Espere um minuto depois de criar a pasta para ela chegar ao computador. Vai encontrá-la dentro da pasta Google Drive, Dropbox ou OneDrive do computador." },
      ],
    },
    {
      title: "Escolha a pasta aqui",
      body: [
        { p: "Clique no botão e procure a pasta que acabou de criar, dentro da pasta Google Drive, Dropbox ou OneDrive. Selecione-a e confirme." },
        { action: "choose-folder" },
        { p: "O navegador pergunta se o Weaver pode **ver e editar ficheiros** nessa pasta. Clique em **Permitir** (às vezes duas vezes). O Weaver só mexe nessa pasta." },
        { tip: "O Weaver guarda tudo baralhado na pasta, por isso abrir os ficheiros não mostra nada legível. Só quem tem o seu ficheiro de campanha consegue ler." },
      ],
    },
    {
      title: "Envie o ficheiro de campanha aos jogadores",
      body: [
        { p: "Os jogadores precisam de um pequeno ficheiro seu. Ele diz ao Weaver deles qual é a campanha e como chegar à pasta." },
        { action: "share-file" },
        { p: "Envie esse ficheiro a cada jogador como quiser: chat, email, uma pen. Depois cada jogador:" },
        {
          ol: [
            "Abre o Weaver no Chrome ou no Edge.",
            "Vai a **Campanhas**, clica em **Entrar com um ficheiro…** e escolhe o seu ficheiro.",
            "Clica em **Escolher a pasta…** e seleciona a pasta partilhada no computador.",
            "Clica em **Nova personagem nesta campanha**. Já está.",
          ],
        },
        { tip: "As suas notas das sessões nunca vão neste ficheiro nem na pasta. Ficam no seu computador." },
      ],
    },
    {
      title: "Tudo pronto",
      body: [
        { p: "O grupo está ligado. Quando um jogador cria ou sobe de nível uma personagem, ela aparece no seu separador **Grupo** em poucos minutos. Para ver logo, clique em **Sincronizar agora**." },
        { p: "Se algo parecer errado, abra **Ajuda** no menu: tem todas as mensagens que o Weaver pode mostrar e o que fazer." },
      ],
    },
  ],
  firebase: [
    {
      title: "Do que precisa",
      body: [
        {
          p: "O Firebase é um serviço gratuito da Google que guarda pequenas quantidades de dados online. Vai criar lá um espaço seu (chamado **projeto**) para esta campanha. Os jogadores não precisam de fazer nada além de abrir o ficheiro que lhes envia, em qualquer navegador.",
        },
        { ul: ["Cerca de **10 a 15 minutos**, uma vez.", "Uma **conta Google** (a do Gmail serve).", "Sem pagamentos: o plano gratuito chega bem para um grupo. Não adicione cartão."] },
        { tip: "Mantenha esta janela aberta. Vai alternar entre o Weaver e o site do Firebase. Cada passo diz exatamente onde clicar." },
      ],
    },
    {
      title: "Crie o seu projeto Firebase",
      body: [
        { action: "open-firebase" },
        {
          ol: [
            "Entre com a sua conta Google se for pedido.",
            "Clique em **Criar um projeto** (pode dizer **Adicionar projeto** ou **Começar**).",
            "Escreva um nome, por exemplo **grupo-de-terca**, aceite os termos e clique em **Continuar**.",
            "Quando perguntar sobre o **Google Analytics**, desligue-o. Clique em **Criar projeto**.",
            "Espere até dizer que o projeto está pronto e clique em **Continuar**.",
          ],
        },
        { tip: "Se o Firebase pedir para escolher um plano, fique com o gratuito (chamado **Spark**). O site pode aparecer em inglês: os nomes dos botões estão entre parênteses quando diferem." },
      ],
    },
    {
      title: "Deixe os jogadores entrar sem contas",
      body: [
        { p: "Isto deixa o Weaver de cada jogador ligar-se sozinho, sem nomes de utilizador nem palavras-passe." },
        {
          ol: [
            "No menu à esquerda do site do Firebase, clique em **Build** (Criar) e depois **Authentication** (Autenticação). Se não vir o menu, clique no ícone **☰**.",
            "Clique em **Get started** (Começar).",
            "Abra o separador **Sign-in method** (Método de início de sessão).",
            "Na lista, clique em **Anonymous** (Anónimo).",
            "Ative **Enable** (Ativar) e clique em **Save** (Guardar).",
          ],
        },
      ],
    },
    {
      title: "Crie a base de dados",
      body: [
        { p: "É aqui que ficam a campanha e as personagens." },
        {
          ol: [
            "No menu da esquerda, clique em **Build** e depois **Firestore Database**.",
            "Clique em **Create database** (Criar base de dados).",
            "Escolha uma localização perto de si e clique em **Next** (Seguinte).",
            "Escolha **Start in production mode** (Iniciar no modo de produção) e clique em **Create** (Criar). Espere um pouco.",
          ],
        },
        { tip: '"Modo de produção" parece assustador, mas é a escolha segura: ninguém lê nada até o próximo passo deixar o seu grupo entrar.' },
      ],
    },
    {
      title: "Cole as regras de proteção do Weaver",
      body: [
        { p: "Estas regras decidem quem pode ver e alterar: só os jogadores que aprovar veem a campanha, e cada jogador só altera a sua própria personagem." },
        { action: "copy-rules" },
        {
          ol: [
            "No Firebase, ainda em **Firestore Database**, abra o separador **Rules** (Regras).",
            "Clique dentro da caixa de texto grande, selecione tudo (**Ctrl+A**, ou **Cmd+A** no Mac) e apague.",
            "Cole as regras que copiou (**Ctrl+V**, ou **Cmd+V**).",
            "Clique em **Publish** (Publicar).",
          ],
        },
      ],
    },
    {
      title: "Copie as definições do projeto para o Weaver",
      body: [
        { p: "Último passo: dizer ao Weaver onde está o seu projeto." },
        {
          ol: [
            "No Firebase, clique no **ícone da roda dentada ⚙** no topo do menu da esquerda e depois **Project settings** (Definições do projeto).",
            "Desça até **Your apps** (As suas apps) e clique no ícone redondo **</>** (Web).",
            "Escreva uma alcunha qualquer, por exemplo **weaver**. Deixe a outra caixa por marcar. Clique em **Register app** (Registar app).",
            "O Firebase mostra um código que começa por **const firebaseConfig = {**. Selecione esse código todo e copie.",
            "Cole-o na caixa abaixo e clique em **Ligar**.",
          ],
        },
        { action: "paste-config" },
        { tip: "Este código não é uma palavra-passe: só diz onde está o projeto. O que o protege são as regras do passo anterior." },
      ],
    },
    {
      title: "Convide os jogadores",
      body: [
        { p: "Os jogadores entram com um link. Mostre-lhes o código para lerem com a câmara do telemóvel, ou envie o link." },
        { action: "invite" },
        { p: "Depois cada jogador:" },
        {
          ol: [
            "Abre o link, em qualquer navegador.",
            "Escreve o nome e clica em **Pedir para entrar**.",
            "Espera por si. Na página da campanha aparece uma caixa amarela **Dispositivos a pedir para entrar** com o nome dele: clique em **Aprovar**.",
            "Depois disso, clica em **Nova personagem nesta campanha**.",
          ],
        },
        { tip: "Aprove só nomes que reconhece. Se outra pessoa recebeu o link, clique em **Recusar** e ela não vê nada." },
      ],
    },
    {
      title: "Tudo pronto",
      body: [
        { p: "O grupo está ligado. Quando um jogador cria ou sobe de nível uma personagem, ela aparece no seu separador **Grupo** em poucos minutos. Para ver logo, clique em **Sincronizar agora**." },
        { p: "Se algo parecer errado, abra **Ajuda** no menu: tem todas as mensagens que o Weaver pode mostrar e o que fazer." },
      ],
    },
  ],
  /** Reaproveita os passos do Firebase da campanha que servem como estão (projeto, base de dados, definições). */
  get personal() {
    const f = this.firebase;
    return [
      {
        title: "Do que precisa",
        body: [
          {
            p: "O Firebase é um serviço gratuito da Google que guarda pequenas quantidades de dados online. Vai criar lá um espaço seu (chamado **projeto**). O Weaver guarda lá as suas personagens e campanhas, cifradas, e todos os dispositivos que ligar ficam a par.",
          },
          { ul: ["Cerca de **10 minutos**, uma vez.", "Uma **conta Google** (a do Gmail serve).", "Sem pagamentos: o plano gratuito chega bem para uma pessoa. Não adicione cartão."] },
          {
            warn: "Faça isto **num só dispositivo**. Os outros dispositivos juntam-se no fim com um **código de transferência**. Configurar outra vez noutro dispositivo cria um espaço separado e vazio, que não sincroniza com este.",
          },
          { tip: "Já usa o Firebase numa campanha que mestra? Use esse mesmo projeto: salte para o passo das regras e publique as regras novas." },
        ],
      },
      f[1],
      {
        title: "Deixe o Weaver entrar sem conta",
        body: [
          { p: "Isto deixa o Weaver ligar-se sozinho, sem nome de utilizador nem palavra-passe." },
          {
            ol: [
              "No menu à esquerda do site do Firebase, clique em **Build** (Criar) e depois **Authentication** (Autenticação). Se não vir o menu, clique no ícone **☰**.",
              "Clique em **Get started** (Começar).",
              "Abra o separador **Sign-in method** (Método de início de sessão).",
              "Na lista, clique em **Anonymous** (Anónimo).",
              "Ative **Enable** (Ativar) e clique em **Save** (Guardar).",
            ],
          },
        ],
      },
      f[3],
      {
        title: "Cole as regras de proteção do Weaver",
        body: [
          { p: "Estas regras garantem que só o próprio utilizador pode ver e alterar os seus dados." },
          { action: "copy-rules" as const },
          { tip: "Vai reutilizar o projeto da campanha? Faça este passo na mesma: as regras têm agora uma parte para os seus dispositivos e, sem ela, o Firebase recusa o acesso." },
          {
            ol: [
              "No Firebase, ainda em **Firestore Database**, abra o separador **Rules** (Regras).",
              "Clique dentro da caixa de texto grande, selecione tudo (**Ctrl+A**, ou **Cmd+A** no Mac) e apague.",
              "Cole as regras que copiou (**Ctrl+V**, ou **Cmd+V**).",
              "Clique em **Publish** (Publicar).",
            ],
          },
        ],
      },
      f[5],
      {
        title: "Junte os seus outros dispositivos",
        body: [
          { p: "Este dispositivo está ligado. Em cada um dos seus outros dispositivos:" },
          {
            ol: [
              "Aqui, em **Definições**, clique em **Mostrar o meu código de transferência** e depois **Copiar**. Envie-o a si mesmo (por exemplo por email ou numa app de notas).",
              "No outro dispositivo, abra o Weaver e vá a **Definições**, **Sincronizar entre dispositivos**.",
              "Cole o código em **Cole um código do seu outro dispositivo** e clique em **Usar este código**.",
            ],
          },
          { warn: "Quem tiver esse código pode ler os seus dados sincronizados e fazer-se passar por si. Envie-o só a si mesmo." },
          { p: "As alterações chegam aos outros dispositivos em cerca de meio minuto enquanto o Weaver estiver aberto." },
        ],
      },
    ];
  },
  help: [
    {
      id: "start",
      title: "Primeiros passos",
      body: [
        { p: "O Weaver ajuda a criar e jogar personagens para jogos de fantasia de 5.ª edição. Tudo fica guardado neste navegador, neste computador." },
        {
          ol: [
            "Abra **Personagens** no menu e clique em **Nova personagem**. Em **Todas as personagens** estão todas as que criou.",
            "Siga os passos numerados. Cada um explica as escolhas. Clique em **Seguinte** quando acabar um passo.",
            "Quando todos os passos estiverem feitos, o separador **Jogar** desbloqueia: regista pontos de vida, magias e descansos durante o jogo.",
            "Para imprimir a ficha, abra o separador **Ficha** e depois **⋯ > Imprimir a ficha**.",
            "Para mostrar a personagem aos amigos, escolha **⋯ > Partilhar uma imagem**. Faz uma imagem para uma publicação ou uma história; é você quem decide para onde a envia. A **Tapeçaria** é outra: uma faixa bordada por cada sessão jogada.",
          ],
        },
        {
          warn: "Limpar os dados do navegador apaga as personagens. De vez em quando, abra **Todas as personagens** e escolha **⋯ > Exportar todas** para guardar uma cópia. O Weaver vai lembrando.",
        },
      ],
    },
    {
      id: "campaigns",
      title: "Campanhas",
      body: [
        { p: "Uma campanha é o jogo do seu grupo. O Mestre cria-a; os jogadores entram nela." },
        {
          table: {
            head: ["Se é…", "Faça isto"],
            rows: [
              ["O Mestre", "**Campanhas > Nova campanha**. Em **Regras**, escolha os livros permitidos, o nível inicial e as regras da casa. Depois ligue o grupo (abaixo) ou envie ficheiros à mão."],
              ["Jogador", "O link que o Mestre enviou, ou **Campanhas > Entrar com um ficheiro…**. Depois **Nova personagem nesta campanha**: só vê o que o Mestre permitiu."],
            ],
          },
        },
        {
          p: "Sem ligação, os jogadores enviam o ficheiro da personagem ao Mestre (**⋯ > Exportar para ficheiro**) e o Mestre adiciona-o com **Adicionar ficheiros de personagem…** no separador **Grupo**.",
        },
        {
          p: "**Começar a partir de uma aventura.** **Nova campanha** também oferece **O Sino Afogado**, uma aventura curta que vem com o Weaver, e qualquer ficheiro de aventura que lhe derem (**Uma aventura de um ficheiro…**). Está tudo preparado: **Sessões > Cenas** guia-o, com palavras para ler em voz alta, quem lá está e o combate à mão. Para partilhar uma campanha sua da mesma maneira, abra o menu **⋯** e escolha **Fazer dela uma aventura**.",
        },
      ],
    },
    {
      id: "connect",
      title: "Ligar o grupo",
      body: [
        {
          p: "**Jogam na mesma sala?** Clique em **Abrir a mesa de hoje** na primeira página da campanha. Cada jogador lê o código do seu ecrã com a câmara do telemóvel, e o Mestre lê o que lhes aparece. A partir daí todos os ecrãs acompanham o jogo: lançamentos, pontos de vida, turnos e mapas. Todos têm de estar no mesmo Wi-Fi (o ponto de acesso de um telemóvel também serve), nada passa pela internet, e termina quando a fechar. A aplicação para Linux ainda não consegue fazer isto: use aí o site.",
        },
        {
          p: "Ligar faz com que personagens e alterações às regras viajem sozinhas, sem trocar ficheiros. Só o Mestre configura: abra a campanha e clique numa das duas opções na caixa amarela **Ligar o grupo**. Abre-se um guia passo a passo.",
        },
        {
          table: {
            head: ["", "Pasta partilhada", "Firebase"],
            rows: [
              ["Melhor quando", "Todos usam Chrome ou Edge e usa Google Drive, Dropbox ou OneDrive", "Alguém usa Firefox, Safari ou telemóvel, ou quer que os jogadores não façam nada"],
              ["Tempo", "Cerca de 5 minutos", "Cerca de 10 a 15 minutos"],
              ["O que os jogadores fazem", "Abrem o seu ficheiro e escolhem a pasta uma vez", "Abrem o seu ficheiro, escrevem o nome e esperam pela sua aprovação"],
              ["Custo", "Grátis", "Grátis"],
            ],
          },
        },
        {
          p: "Com o grupo ligado, o GM é avisado de cada negócio dos jogadores: o que compraram, venderam ou deram uns aos outros, e o preço habitual quando pagaram menos. A lista fica em **Resumo > Negócios e mudanças**, com as moedas e os objetos mudados à mão.",
        },
      ],
    },
    {
      id: "calendar",
      title: "Combinar uma data",
      body: [
        { p: "O **Calendário** de uma campanha mostra as sessões marcadas e ajuda o grupo a encontrar uma data. Cada pessoa vê as horas no seu fuso horário." },
        {
          ol: [
            "**O GM pergunta.** Clique em **Perguntar quando todos podem jogar**, escolha as datas (por exemplo **Próxima semana**), as horas e a duração, e marque os seus horários. As sessões já marcadas, nesta campanha e nas outras, aparecem junto às horas. Depois clique em **Perguntar aos jogadores**.",
            "**Todos respondem.** Marque as horas em que está livre ou ocupado, ou escolha **Sugerir** e clique na hora de início. Vote a favor ou contra cada data sugerida.",
            "**O GM marca.** Clique em **Marcar** ao lado de uma data. Ela aparece no calendário de todos.",
          ],
        },
        { tip: "Um voto contra, ou alguém ocupado a essa hora, torna uma data sugerida **Inválida**. Ela continua na lista, com o motivo." },
        {
          p: "Para ter uma sessão no seu próprio calendário, escolha o dia dela e clique em **Adicionar ao seu calendário**: **Google Calendar**, ou um **Ficheiro de calendário (.ics)** para o Apple Calendar, o Outlook e outros. É uma cópia: adicione-a de novo se a sessão mudar de data.",
        },
      ],
    },
    {
      id: "world",
      title: "O seu mundo (para Mestres)",
      body: [
        { p: "No separador **Mundo** de uma campanha escreve as pessoas, lugares, fações, mapas e notas da história, e decide o que os jogadores veem." },
        {
          ol: [
            "Clique em **Começar com tipos sugeridos** da primeira vez. Pode mudar-lhes o nome ou criar os seus com o botão a seguir aos tipos; um tipo pode ser subtipo de outro (Bairros são um tipo de Lugares).",
            "Clique em **+ Nova entrada…**, escolha um tipo e preencha os campos. Adicione ou remova campos à vontade.",
            "Todas as entradas começam **escondidas**. Clique no **olho** ao lado do nome para a revelar a todos.",
            "Cada campo tem o seu próprio olho: revele o nome e o ofício de um NPC mas mantenha os **Segredos** escondidos.",
            "Para mais controlo, clique no rótulo ao lado do olho: revele só a **algumas personagens**, ou **Quando…** algo acontecer: um **marco da história** que liga, um número de sessão, o nível ou o papel de uma personagem.",
            'Ponha entradas dentro de outras (uma taberna numa cidade numa região): o **+** ao lado de uma entrada na lista cria uma lá dentro, ou arraste uma entrada para cima de outra e ligue-as em **Relações** ("trabalha para", "aliado de"). A vista **Relações** desenha a teia toda; faça duplo clique numa entrada e depois clique noutra para as relacionar.',
            "Dê uma imagem a uma entrada e abra-a em **Mapas** (o botão de ecrã inteiro ocupa a janela toda). As ferramentas à esquerda põem marcadores, desenham regiões e rotas, escrevem texto, pintam o nevoeiro de guerra e medem; **Definições** no painel lateral define a escala, uma grelha de combate, níveis (pisos) e o mapa onde decorre o combate. Cada marcador, região, rota e texto pode ser escondido à parte, e **Mostrar aos jogadores** abre o mapa nos dispositivos deles.",
            "Use **Ver como** para confirmar exatamente o que o jogador de uma personagem vê.",
            "**Esconder tudo** esconde o mundo inteiro e todos os documentos dos jogadores enquanto prepara.",
          ],
        },
        {
          tip: "Os **papéis das personagens** (no separador **Regras**) são coisas como terra natal ou fação. Os jogadores escolhem os seus, ou o Mestre define-os, e pode revelar entradas só, por exemplo, a membros de um culto.",
        },
        { tip: "Em **Combate**, **Novo combate** prepara um combate com antecedência; o botão de reproduzir carrega-o quando começa. Os jogadores não veem nada dele até começar o combate." },
        {
          tip: "**Mapa de combate** em **Combate** abre o combate num mapa do seu mundo, ou numa grelha vazia feita na hora. Os jogadores abrem-no em **Jogar**: no seu turno arrastam a sua peça, tocam em quem atingirem, põem a **Área** de uma magia e enviam o dano. Conta quando clicar em **Aceitar**; toque antes num nome para metade ou nenhum. As **Definições** no painel lateral do mapa dizem quando os jogadores se podem mover.",
        },
        {
          tip: "Em **Som**, escolha uma cena (uma taberna, uma tempestade no mar) e carregue em **Tocar**. Defina a quantidade de cada som, de poucos clientes na taberna a uma sala cheia, e o seu volume; adicione sons e música, também **deste dispositivo**. Toca só no seu dispositivo e continua enquanto usa o resto do Weaver: o botão da nota musical muda a cena ou para-a.",
        },
      ],
    },
    {
      id: "solo",
      title: "Jogar sem Mestre",
      body: [
        { p: "Sem Mestre, ou sem ninguém com quem jogar? O Weaver pode responder pelo mundo enquanto joga com os heróis, só ou em grupo." },
        {
          ol: [
            "Em **Campanhas**, escolha **Jogar sem Mestre**, ou marque **Jogada sem Mestre** nas **Regras** de uma campanha. Comece do zero, ou por uma aventura.",
            "Escolha **Criar um herói**, ou traga um que já tenha. Depois use **Tirar uma cena** e jogue-a: diga o que os seus heróis fazem, e lance os dados nas fichas deles.",
            "Quando só um Mestre poderia saber algo, use **Perguntar ao oráculo** com uma pergunta de sim ou não, e diga quão provável é um sim. Às vezes a resposta traz uma reviravolta.",
            "Sem ideias? Tire **Uma ideia**, **Alguém** para conhecer, **Uma reviravolta**, ou **Um combate** que o grupo aguente.",
            "**Um vilão** tem um plano que ninguém pode ler. Avança sozinho à medida que as cenas levam tempo. Sempre que o estragarem, clique em **Atravessámo-nos no caminho**.",
            "Num combate, clique em **Lançar o turno** num inimigo: ele escolhe um alvo, vai até lá no mapa de combate e lança os dados. Nada conta até aceitar.",
          ],
        },
        {
          tip: "**Terminar a sessão** escreve o que aconteceu em **Sessões** e dá-lhe uma página em branco. As tabelas aleatórias suas, ou de um pacote, de cenas, pessoas, reviravoltas ou ideias são usadas em vez das do Weaver.",
        },
        { warn: "As cenas de uma aventura pronta têm notas para o Mestre. Abra **O que há nela** só depois de lá ter estado." },
      ],
    },
    {
      id: "vow",
      title: "Outro jogo: Vow and Thread",
      body: [
        {
          p: "O Weaver traz também **Vow and Thread**, um pequeno jogo sobre promessas, feito para jogar só ou sem Mestre. Por agora, os textos do jogo estão em inglês. O seu herói faz um voto (vow), ata um fio vermelho (thread) ao pulso e parte.",
        },
        {
          ol: [
            "O começo mais rápido: em **Campanhas**, **Jogar sem Mestre**, e depois **The Silent Well**. Há dois heróis prontos.",
            "Ou crie o seu: **Nova personagem**, **Vow and Thread**. Uma linha sobre quem é, cinco números e três talentos.",
            "Em **Vows**, clique em **Novo** e prometa algo. Sempre que vencer o que está no caminho, **A step closer** marca-o.",
            "É arriscado? Escolha a jogada que serve. O seu dado e um número têm de superar outros dois dados, um a um: os dois é um sucesso em cheio, um custa-lhe algo, nenhum são sarilhos.",
            "**Momentum** é a sorte que já juntou. Quando supera os dados que não conseguiu superar, pode gastá-la toda.",
          ],
        },
        { tip: "**Os seus heróis**, na página de uma história, abre a ficha de cada herói e traz de volta." },
      ],
    },
    {
      id: "rules",
      title: "As suas próprias regras (Oficina)",
      body: [
        { p: "Na **Oficina**, **Novas regras** cria regras que as suas personagens podem usar." },
        {
          ol: [
            "**Alterar umas regras**: escolha as regras de base (5.ª Edição, ou umas suas). Todos os pacotes delas continuam a funcionar; junte as suas subclasses, magias e itens por cima, e escolha de onde vêm os aumentos de atributos.",
            "**O seu próprio sistema**: comece de uma forma (um d20, 2d6, percentagens, reservas de dados, dados maiores, à moda antiga, a história primeiro, ou em branco). Em **Início**, clique em peças já feitas para as adicionar: vida, magia, classes, níveis, stress, um relógio de perigo, uma nave… Os outros separadores mudam cada parte, e **Experimentar** mostra a ficha terminada enquanto o faz.",
            "Depois aparecem entre as regras a escolher quando carrega em **Nova personagem**. Os pacotes feitos para elas são expansões que qualquer pessoa pode escrever.",
          ],
        },
        {
          tip: "As fórmulas dizem como uns números dependem de outros: 10 + @agility. **Inserir…** mostra tudo o que podem usar, e o resultado aparece por baixo. As jogadas podem gastar e mudar contadores, e as opções podem ter preço e requisitos.",
        },
        { tip: "Tudo o que escreve na Oficina guarda-se sozinho ao fim de um momento. Uma entrada com erros espera até estarem corrigidos; **Desfazer alterações** repõe como estava quando a abriu." },
        {
          tip: "O botão **Assistente** na Oficina pode desenhar pacotes, regras e entradas consigo. Propõe cada alteração num cartão; nada muda até a aplicar, e só pode alterar os seus próprios pacotes da Oficina.",
        },
      ],
    },
    {
      id: "devices",
      title: "Usar o Weaver noutro computador ou telemóvel",
      body: [
        { p: "As personagens vivem num dispositivo. Para as ter nos outros:" },
        {
          ul: [
            "**Firebase** (recomendado; Definições > Sincronizar entre dispositivos): funciona em qualquer navegador e no telemóvel. Configure-o **num** dispositivo. Em cada um dos outros, cole o **código de transferência** desse dispositivo (Definições): não repita lá a configuração, senão fica com um espaço próprio e vazio. O código do Firebase que cola na configuração não é secreto; o código de transferência é.",
            "**Pasta de sincronização** (Definições > Sincronizar entre dispositivos): escolha uma pasta que o Google Drive, Dropbox ou OneDrive mantém atualizada. Personagens, campanhas e o acesso às campanhas seguem-no para todos os dispositivos que usem a mesma pasta. Esta pasta é só sua: nunca a partilhe.",
            "**À mão**: **Exportar todas** no dispositivo antigo, **Importar ficheiro** no novo. Para campanhas ligadas, copie também o **código de transferência**: Definições > Usar as suas campanhas noutro dispositivo.",
          ],
        },
        { warn: "O código de transferência deixa um dispositivo agir como si nas campanhas. Cole-o só nos seus dispositivos. Nunca o envie a ninguém, nem ao Mestre." },
      ],
    },
    {
      id: "problems",
      title: "Se algo correr mal",
      body: [
        { p: "Procure a mensagem que o Weaver mostra:" },
        {
          table: {
            head: ["Mensagem", "O que fazer"],
            rows: [
              ['"O início de sessão anónimo está desligado…"', "No Firebase: **Build > Authentication > Sign-in method > Anonymous > Enable > Save**."],
              ['"Não há base de dados Firestore…"', "No Firebase: **Build > Firestore Database > Create database**."],
              [
                '"…não podem ser lidos com a chave deste dispositivo"',
                "Este dispositivo foi configurado à parte. Copie o código de transferência de um dispositivo que já sincroniza e cole-o aqui (Definições).",
              ],
              ['"O Firebase recusou o acesso…"', "Faltam as regras de proteção. Abra outra vez o guia e repita o passo das **regras**."],
              [
                '"Este Firebase já está ligado"',
                "Alguém configurou este projeto antes. Se foi você, noutro dispositivo, cancele e cole aqui o código de transferência dele (Definições). Se foi outra pessoa, fale primeiro com ela.",
              ],
              ['"…pertence a outro dispositivo"', "Está noutro computador, não o que ligou a campanha. Copie o código de transferência desse computador (Definições)."],
              ['"…gastou a quota gratuita de hoje"', "Raro. Espere até amanhã; continua sozinho."],
              ['"Este navegador não pode usar pastas"', "Use o Chrome ou o Edge, a aplicação de computador, ou ligue com o Firebase."],
              ["Um botão **Voltar a ligar**", "O navegador esqueceu a autorização depois de reiniciar. Clique e permita."],
              ['"Escolher a pasta…" (jogador)', "Escolha a pasta partilhada. Não a encontra? No Google Drive ou OneDrive, adicione primeiro um atalho (ver o guia)."],
              ['"À espera de que o seu Mestre aprove…" (jogador)', "O Mestre tem de clicar em **Aprovar** na página da campanha."],
              [
                '"…foi alterada a partir de outro dispositivo" (Mestre)',
                "Se esse jogador mudou de dispositivo ou limpou o navegador, clique em **Aceitar esta alteração**. Se não, ignore: a sua cópia fica.",
              ],
              [
                '"…foi enviada primeiro por outro dispositivo" (jogador)',
                "Peça ao Mestre para clicar no ícone de **desbloquear** na linha da sua personagem em **Grupo**, ou copie o código de transferência do dispositivo antigo.",
              ],
              ['"As regras … não vieram do seu Mestre" (jogador)', "Outra pessoa alterou a campanha. O Weaver ignorou. Avise o Mestre."],
            ],
          },
        },
      ],
    },
    {
      id: "privacy",
      title: "Privacidade",
      body: [
        {
          ul: [
            "O Weaver não tem servidor e não recolhe nada. Os dados ficam nos seus dispositivos e na pasta ou projeto Firebase que escolher. Esse armazenamento é seu, segundo os termos da empresa que o gere.",
            "O que o Weaver põe no armazenamento partilhado vai baralhado com uma chave que só existe no ficheiro de campanha: quem espreitar a pasta ou o Firebase não consegue ler.",
            "Cada parte leva também a marca de quem a escreveu, por isso ninguém se pode fazer passar pelo Mestre nem substituir a personagem de outro.",
            "As notas das sessões, os livros e as definições nunca saem do seu dispositivo.",
          ],
        },
      ],
    },
  ],
};

export default pt;
