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
          p: "O Firebase é um serviço gratuito da Google que guarda pequenas quantidades de dados online. Vai criar lá um espaço seu (chamado **projeto**) para esta campanha.",
        },
        { p: "Os jogadores não precisam de fazer nada além de abrir o ficheiro que lhes envia, em qualquer navegador." },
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
            p: "O Firebase é um serviço gratuito da Google que guarda pequenas quantidades de dados online. Vai criar lá um espaço seu (chamado **projeto**).",
          },
          { p: "O Weaver guarda lá as suas personagens e campanhas, cifradas, e todos os dispositivos que ligar ficam a par." },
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
        { p: "O Weaver cria personagens para jogos de fantasia de 5.ª edição e ajuda a jogá-las. Tudo fica guardado neste navegador, neste computador." },
        {
          ol: [
            "Abra **Personagens** e clique em **Nova personagem**.",
            "Siga os passos. Cada um explica as escolhas, e **Seguinte** leva ao próximo.",
            "Com todos os passos feitos, **Jogar** desbloqueia: pontos de vida, magias e descansos.",
          ],
        },
        { warn: "Limpar os dados do navegador apaga as personagens. De vez em quando, abra **Todas as personagens** e escolha **⋯ > Exportar todas** para guardar uma cópia." },
        { fold: "Imprimir a ficha", body: [{ p: "Abra o separador **Ficha** e depois **⋯ > Imprimir a ficha**." }] },
        {
          fold: "Mostrar a personagem aos amigos",
          body: [
            { p: "**⋯ > Partilhar uma imagem** faz uma imagem para uma publicação ou uma história. É você quem decide para onde a envia." },
            { p: "A **Tapeçaria** é outra: uma faixa bordada por cada sessão jogada." },
          ],
        },
      ],
    },
    {
      id: "campaigns",
      title: "Campanhas",
      body: [
        { p: "Uma campanha é o jogo do seu grupo. O Mestre cria-a; os jogadores entram nela." },
        { h: "Se é o Mestre" },
        { ol: ["Clique em **Campanhas > Nova campanha**.", "Em **Regras**, escolha os livros permitidos, o nível inicial e as regras da casa.", "Traga os jogadores: o tópico seguinte mostra como."] },
        { h: "Se é jogador" },
        { ol: ["Abra o link que o Mestre enviou, ou escolha **Campanhas > Entrar com um ficheiro…**.", "Clique em **Nova personagem nesta campanha**. Só vê o que o Mestre permitiu."] },
        {
          fold: "Jogar sem ligar o grupo",
          body: [{ ol: ["O jogador envia ao Mestre o ficheiro da personagem: **⋯ > Exportar para ficheiro**.", "O Mestre adiciona-o em **Grupo**, com **Adicionar ficheiros de personagem…**."] }],
        },
        {
          fold: "Começar a partir de uma aventura",
          body: [
            { p: "**Nova campanha** também oferece **O Sino Afogado**, uma aventura curta que vem com o Weaver. Se lhe deram outra, escolha **Uma aventura de um ficheiro…**." },
            { p: "**Procurar campanhas online…** mostra o que outros Mestres partilharam. O Weaver também propõe adicionar os pacotes de que a campanha precisa." },
            { p: "Está tudo preparado. **Sessões > Cenas** tem palavras para ler em voz alta, quem lá está e o combate à mão." },
          ],
        },
        {
          fold: "Fazer da sua campanha uma aventura",
          body: [
            { p: "Abra o menu **⋯** da campanha e escolha **Fazer dela uma aventura**. Assim, outros também a podem jogar." },
            { p: "Escolha se vai só o mundo ou também os heróis. O Weaver pergunta primeiro a cada jogador pelo seu herói." },
            { p: "Guarde-a num ficheiro, ou escolha **Partilhar online…** para a oferecer a todos os Mestres." },
          ],
        },
      ],
    },
    {
      id: "connect",
      title: "Ligar o grupo",
      body: [
        { p: "Há duas maneiras, e só o Mestre as configura." },
        { h: "Na mesma sala" },
        {
          ol: [
            "Na primeira página da campanha, o Mestre clica em **Abrir a mesa de hoje**.",
            "Cada jogador lê o código desse ecrã com a câmara do telemóvel.",
            "O Mestre lê o código que aparece a cada jogador.",
          ],
        },
        { p: "A partir daí todos os ecrãs acompanham o jogo: lançamentos, pontos de vida, turnos e mapas." },
        {
          fold: "O que é preciso",
          body: [
            {
              ul: [
                "Todos no mesmo Wi-Fi. O ponto de acesso de um telemóvel também serve.",
                "Nada de internet: nada passa por ela. A mesa termina quando a fechar.",
                "O site, se usa Linux: a aplicação de computador ainda não consegue fazer isto aí.",
              ],
            },
          ],
        },
        { h: "De qualquer lugar" },
        { p: "Personagens e alterações às regras viajam sozinhas, sem trocar ficheiros. Abra a campanha, escolha uma destas opções em **Ligar o grupo**, e abre-se um guia." },
        {
          table: {
            head: ["", "Pasta partilhada", "Firebase"],
            rows: [
              ["Melhor quando", "Todos usam Chrome ou Edge, e tem Google Drive, Dropbox ou OneDrive", "Alguém usa Firefox, Safari ou telemóvel, ou quer que seja fácil para os jogadores"],
              ["Tempo", "Cerca de 5 minutos", "Cerca de 10 a 15 minutos"],
              ["O que os jogadores fazem", "Abrem o seu ficheiro e escolhem a pasta uma vez", "Abrem o seu ficheiro, escrevem o nome e esperam pela sua aprovação"],
              ["Custo", "Grátis", "Grátis"],
            ],
          },
        },
        {
          fold: "Ver os negócios dos jogadores",
          body: [
            { p: "Com o grupo ligado, sabe o que compraram, venderam ou deram uns aos outros, e o preço habitual quando pagaram menos." },
            { p: "A lista fica em **Resumo > Negócios e mudanças**, com as moedas e os objetos mudados à mão." },
          ],
        },
      ],
    },
    {
      id: "calendar",
      title: "Combinar uma data",
      body: [
        { p: "O **Calendário** de uma campanha mostra as sessões marcadas e ajuda a encontrar uma data. Cada pessoa vê-o no seu fuso horário." },
        { h: "O Mestre pergunta" },
        {
          ol: [
            "Clique em **Perguntar quando todos podem jogar**.",
            "Escolha as datas, as horas e a duração.",
            "Marque os seus horários. As sessões já marcadas aparecem junto às horas.",
            "Clique em **Perguntar aos jogadores**.",
          ],
        },
        { h: "Todos respondem" },
        {
          ul: [
            "Marque as horas em que está livre ou ocupado, ou escolha **Sugerir** e clique na hora de início.",
            "Vote a favor ou contra cada data sugerida. Enquanto estiver ocupado a essa hora, o seu voto a favor conta como contra.",
          ],
        },
        { h: "O Mestre marca" },
        { p: "Clique em **Marcar** ao lado de uma data. Ela aparece no calendário de todos." },
        { fold: "Porque é que uma data é inválida", body: [{ p: "Alguém votou contra, ou está ocupado a essa hora. Ela continua na lista, com o motivo." }] },
        {
          fold: "Pôr uma sessão no seu próprio calendário",
          body: [
            { p: "Escolha o dia dela e clique em **Adicionar ao seu calendário**: **Google Calendar**, ou um **Ficheiro de calendário (.ics)** para o Apple Calendar, o Outlook e outros." },
            { p: "É uma cópia: adicione-a de novo se a sessão mudar de data." },
          ],
        },
      ],
    },
    {
      id: "world",
      title: "O seu mundo (para Mestres)",
      body: [
        { p: "No separador **Mundo** de uma campanha escreve as pessoas, lugares e notas da história, e decide o que os jogadores veem." },
        {
          ol: [
            "Da primeira vez, clique em **Começar com tipos sugeridos**.",
            "Clique em **+ Nova entrada…**, escolha um tipo e preencha os campos.",
            "Todas as entradas começam **escondidas**. Clique no **olho** ao lado do nome para a revelar a todos.",
          ],
        },
        {
          fold: "Revelar só uma parte, ou só a alguns",
          body: [
            {
              ul: [
                "Cada campo tem o seu próprio olho: revele o nome de um NPC mas mantenha os **Segredos** escondidos.",
                "Clique no rótulo ao lado do olho para revelar só a **algumas personagens**.",
                "Ou escolha **Quando…**: num **marco da história** que liga, num número de sessão, ou com o nível ou o papel de uma personagem.",
                "**Ver como** mostra exatamente o que o jogador de uma personagem vê.",
                "**Esconder tudo** esconde o mundo inteiro e todos os documentos dos jogadores enquanto prepara.",
              ],
            },
          ],
        },
        {
          fold: "Papéis das personagens",
          body: [
            { p: "São coisas como terra natal ou fação, no separador **Regras**. Os jogadores escolhem os seus, ou o Mestre define-os." },
            { p: "Depois pode revelar entradas só, por exemplo, a membros de um culto." },
          ],
        },
        {
          fold: "Os seus próprios tipos de entradas",
          body: [{ p: "O botão a seguir aos tipos cria novos, e pode mudar o nome aos que tem. Um tipo pode ser subtipo de outro: Bairros são um tipo de Lugares." }],
        },
        {
          fold: "Juntar entradas",
          body: [
            {
              ul: [
                "O **+** ao lado de uma entrada cria uma lá dentro, como uma taberna numa cidade. Também pode arrastar uma para cima de outra.",
                'As **Relações** ligam-nas: "trabalha para", "aliado de".',
                "A vista **Relações** desenha a teia toda. Faça duplo clique numa entrada e depois clique noutra para as relacionar.",
              ],
            },
          ],
        },
        {
          fold: "Mapas",
          body: [
            {
              ul: [
                "Dê uma imagem a uma entrada e abra-a em **Mapas**. O botão de ecrã inteiro ocupa a janela toda.",
                "As ferramentas à esquerda põem marcadores, desenham regiões e rotas, escrevem texto, pintam o nevoeiro de guerra e medem.",
                "**Definições** no painel lateral tem a escala, uma grelha de combate, níveis (pisos) e o mapa onde decorre o combate.",
                "Cada marcador, região, rota e texto pode ser escondido à parte.",
                "**Mostrar aos jogadores** abre o mapa nos dispositivos deles.",
              ],
            },
          ],
        },
        {
          fold: "Preparar um combate",
          body: [{ p: "Em **Combate**, **Novo combate** prepara um com antecedência. O botão de reproduzir carrega-o quando começa; até lá, os jogadores não veem nada dele." }],
        },
        {
          fold: "Combater num mapa",
          body: [
            {
              ul: [
                "**Mapa de combate** em **Combate** abre o combate num mapa do seu mundo, ou numa grelha vazia.",
                "Os jogadores abrem-no em **Jogar**. No seu turno arrastam a sua peça, tocam em quem atingirem, põem a **Área** de uma magia e enviam o dano.",
                "Conta quando clicar em **Aceitar**. Toque antes num nome para metade ou nenhum.",
                "As **Definições** no painel lateral do mapa dizem quando os jogadores se podem mover.",
              ],
            },
          ],
        },
        {
          fold: "Sons e música",
          body: [
            {
              ul: [
                "Em **Som**, escolha uma cena (uma taberna, uma tempestade no mar) e carregue em **Tocar**.",
                "Defina a quantidade de cada som e o seu volume.",
                "Adicione sons e música, também **deste dispositivo**.",
                "Toca só no seu dispositivo e continua enquanto usa o resto do Weaver. O botão da nota musical muda a cena ou para-a.",
              ],
            },
          ],
        },
      ],
    },
    {
      id: "solo",
      title: "Jogar sem Mestre",
      body: [
        { p: "O Weaver pode responder pelo mundo enquanto joga com os heróis, só ou em grupo." },
        {
          ol: [
            "Em **Campanhas**, escolha **Jogar sem Mestre**. Comece do zero, ou por uma aventura.",
            "Escolha **Criar um herói**, ou traga um que já tenha.",
            "Use **Tirar uma cena** e jogue-a: diga o que os heróis fazem, e lance os dados nas fichas deles.",
          ],
        },
        { warn: "As cenas de uma aventura pronta têm notas para o Mestre. Abra **O que há nela** só depois de lá ter estado." },
        {
          fold: "Quando só um Mestre poderia saber",
          body: [{ p: "Use **Perguntar ao oráculo** com uma pergunta de sim ou não, e diga quão provável é um sim. Às vezes a resposta traz uma reviravolta." }],
        },
        { fold: "Quando não tem ideias", body: [{ p: "Tire **Uma ideia**, **Alguém** para conhecer, **Uma reviravolta**, ou **Um combate** que o grupo aguente." }] },
        {
          fold: "O vilão",
          body: [{ p: "**Um vilão** tem um plano que ninguém pode ler. Avança sozinho à medida que as cenas levam tempo. Sempre que o estragarem, clique em **Atravessámo-nos no caminho**." }],
        },
        { fold: "Combates", body: [{ p: "Clique em **Lançar o turno** num inimigo: ele escolhe um alvo, vai até lá no mapa de combate e lança os dados. Nada conta até aceitar." }] },
        { fold: "Terminar uma sessão", body: [{ p: "**Terminar a sessão** escreve o que aconteceu em **Sessões** e dá-lhe uma página em branco." }] },
        { fold: "Usar as suas próprias tabelas", body: [{ p: "As tabelas aleatórias de cenas, pessoas, reviravoltas ou ideias são usadas em vez das do Weaver. Podem ser suas, ou de um pacote." }] },
        { fold: "Jogar assim uma campanha que já tem", body: [{ p: "Marque **Jogada sem Mestre** nas **Regras** dela." }] },
      ],
    },
    {
      id: "vow",
      title: "Outro jogo: Vow and Thread",
      body: [
        {
          p: "**Vow and Thread** é um pequeno jogo sobre promessas, feito para jogar só ou sem Mestre. O seu herói faz um voto (vow), ata um fio vermelho (thread) ao pulso e parte. Por agora, os textos do jogo estão em inglês.",
        },
        { h: "O começo mais rápido" },
        { p: "Em **Campanhas**, escolha **Jogar sem Mestre**, e depois **The Silent Well**. Há dois heróis prontos." },
        { h: "O seu próprio herói" },
        { p: "Clique em **Nova personagem**, e depois em **Vow and Thread**. Escreva uma linha sobre quem é, e escolha cinco números e três talentos." },
        { fold: "Votos", body: [{ p: "Em **Vows**, clique em **Novo** e prometa algo. Sempre que vencer o que está no caminho, **A step closer** marca-o." }] },
        {
          fold: "Quando é arriscado",
          body: [
            { p: "Escolha a jogada que serve. O seu dado e um número têm de superar outros dois dados, um a um:" },
            { ul: ["Os dois: um sucesso em cheio.", "Um: custa-lhe algo.", "Nenhum: sarilhos."] },
          ],
        },
        { fold: "Momentum", body: [{ p: "**Momentum** é a sorte que já juntou. Quando supera os dados que não conseguiu superar, pode gastá-la toda." }] },
        { fold: "As fichas dos heróis", body: [{ p: "**Os seus heróis**, na página de uma história, abre a ficha de cada herói e traz de volta." }] },
      ],
    },
    {
      id: "rules",
      title: "As suas próprias regras (Oficina)",
      body: [
        { p: "Na **Oficina**, **Novas regras** cria regras que as suas personagens podem usar. Depois aparecem quando carrega em **Nova personagem**." },
        { h: "Alterar umas regras" },
        {
          ul: [
            "Escolha as regras de base: 5.ª Edição, ou umas suas. Todos os pacotes delas continuam a funcionar.",
            "Junte as suas subclasses, magias e itens por cima.",
            "Escolha de onde vêm os aumentos de atributos.",
          ],
        },
        { h: "O seu próprio sistema" },
        {
          ol: [
            "Comece de uma forma: um d20, 2d6, percentagens, reservas de dados, a história primeiro, em branco e mais.",
            "Em **Início**, clique em peças já feitas para as adicionar: vida, magia, classes, um relógio de perigo, uma nave…",
            "Mude qualquer parte nos outros separadores. **Experimentar** mostra a ficha terminada enquanto o faz.",
          ],
        },
        { p: "Qualquer pessoa pode escrever pacotes para o seu sistema, como expansões." },
        {
          fold: "Fórmulas",
          body: [
            {
              ul: [
                "Fazem uns números depender de outros: 10 + @agility.",
                "**Inserir…** mostra tudo o que podem usar, e o resultado aparece por baixo.",
                "As jogadas podem gastar e mudar contadores, e as opções podem ter preço e requisitos.",
              ],
            },
          ],
        },
        {
          fold: "Guardar e desfazer",
          body: [
            { p: "Tudo o que escreve guarda-se sozinho ao fim de um momento. Uma entrada com erros espera até estarem corrigidos." },
            { p: "**Desfazer alterações** repõe como estava quando a abriu." },
          ],
        },
        { fold: "Partilhar o seu pacote", body: [{ p: "Em **Verificar e exportar**, escolha **Partilhar online…**. Alguém do Weaver vê-o e depois todos o encontram em **Pacotes**." }] },
        {
          fold: "Ajuda do assistente",
          body: [{ p: "O botão **Assistente** desenha pacotes, regras e entradas consigo. Nada muda até o aplicar, e só pode alterar os seus próprios pacotes da Oficina." }],
        },
      ],
    },
    {
      id: "devices",
      title: "Usar o Weaver noutro computador ou telemóvel",
      body: [
        { p: "As personagens vivem num dispositivo. Há três maneiras de as ter nos outros." },
        { h: "Firebase (recomendado)" },
        { p: "Funciona em qualquer navegador e no telemóvel." },
        {
          ol: [
            "**Num** dispositivo, configure-o em **Definições > Sincronizar entre dispositivos**.",
            "Em cada um dos outros, abra a mesma página e cole o **código de transferência** do primeiro. Não repita lá a configuração, senão fica com um espaço próprio e vazio.",
          ],
        },
        { h: "Pasta de sincronização" },
        {
          ol: [
            "Em **Definições > Sincronizar entre dispositivos**, escolha uma pasta que o Google Drive, Dropbox ou OneDrive mantém atualizada.",
            "Escolha a mesma pasta nos outros dispositivos. As personagens e campanhas seguem-no.",
          ],
        },
        { p: "Esta pasta é só sua: nunca a partilhe." },
        { h: "À mão" },
        {
          ol: [
            "**Exportar todas** no dispositivo antigo, **Importar ficheiro** no novo.",
            "Para campanhas ligadas, copie também o **código de transferência**, em **Definições > Sincronizar entre dispositivos**.",
          ],
        },
        { warn: "O código de transferência deixa um dispositivo agir como si nas campanhas. Cole-o só nos seus dispositivos. Nunca o envie a ninguém, nem ao Mestre." },
        { fold: "O código do Firebase é secreto?", body: [{ p: "Não. O código que cola na configuração não é secreto; o código de transferência é." }] },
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
            "O Weaver não tem servidor e não recolhe nada. Os dados ficam nos seus dispositivos.",
            "Se ligar o grupo ou sincronizar, vão também para a pasta ou projeto Firebase que escolher. Esse armazenamento é seu, segundo os termos da empresa que o gere.",
            "O que o Weaver lá põe vai baralhado: quem espreitar a pasta ou o Firebase não consegue ler.",
            "Cada parte leva a marca de quem a escreveu, por isso ninguém se pode fazer passar pelo Mestre nem substituir a personagem de outro.",
            "As notas das sessões, os livros e as definições nunca são enviados ao grupo.",
          ],
        },
      ],
    },
  ],
};

export default pt;
