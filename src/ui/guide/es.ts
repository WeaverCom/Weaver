import type { GuideText } from "./types";

const es: GuideText = {
  folder: [
    {
      title: "Lo que necesitas",
      body: [
        {
          p: "Esto conecta tu grupo a través de una carpeta en la nube, como Google Drive. Los personajes de tus jugadores aparecerán solos en tu campaña, y ellos recibirán tus cambios de reglas sin que envíes nada.",
        },
        {
          ul: [
            "Unos **5 minutos**.",
            "**Google Drive**, **Dropbox** u **OneDrive**, con su aplicación instalada en este ordenador (la que pone tus archivos de la nube en una carpeta normal).",
            "**Chrome** o **Edge**, o la aplicación de escritorio de Weaver. Firefox y Safari no pueden abrir carpetas: si alguien del grupo los usa, vuelve atrás y elige la otra opción.",
          ],
        },
        { tip: "¿No sabes si la aplicación está instalada? Busca una carpeta Google Drive, Dropbox u OneDrive en el explorador de archivos. Si está, ya puedes empezar." },
      ],
    },
    {
      title: "Crea una carpeta y compártela",
      body: [
        { p: "Crea una carpeta nueva y vacía solo para esta campaña y compártela con tus jugadores. Elige tu servicio:" },
        {
          services: {
            gdrive: [
              "Ve a **drive.google.com**.",
              "Haz clic en **Nuevo** y luego **Carpeta nueva**. Ponle el nombre de tu campaña y haz clic en **Crear**.",
              "Haz clic derecho en la carpeta y elige **Compartir**.",
              "Escribe el correo de cada jugador. Junto a su nombre, comprueba que diga **Editor**. Haz clic en **Enviar**.",
              "Diles a tus jugadores: abran **Compartido conmigo**, hagan clic derecho en la carpeta, elijan **Organizar > Añadir acceso directo** y luego **Mi unidad**. Sin este paso la carpeta no aparece en su ordenador.",
            ],
            dropbox: [
              "Abre la carpeta Dropbox de tu ordenador (o **dropbox.com**).",
              "Crea una carpeta nueva con el nombre de tu campaña.",
              "Haz clic derecho en la carpeta y elige **Compartir**.",
              "Escribe el correo de cada jugador, elige **Puede editar** y haz clic en **Compartir**.",
              "Tus jugadores aceptan la invitación por correo. La carpeta aparece entonces en su Dropbox.",
            ],
            onedrive: [
              "Abre **onedrive.live.com** (o la carpeta OneDrive de tu ordenador).",
              "Haz clic en **Nuevo > Carpeta** y ponle el nombre de tu campaña.",
              "Selecciona la carpeta y haz clic en **Compartir**.",
              "Elige **Puede editar**, escribe el correo de cada jugador y haz clic en **Enviar**.",
              "Diles a tus jugadores: abran **Compartido**, seleccionen la carpeta y elijan **Agregar acceso directo a Mis archivos**. Sin este paso la carpeta no aparece en su ordenador.",
            ],
          },
        },
        { tip: "Espera un minuto después de crear la carpeta para que llegue a tu ordenador. La encontrarás dentro de la carpeta Google Drive, Dropbox u OneDrive del ordenador." },
      ],
    },
    {
      title: "Elige la carpeta aquí",
      body: [
        { p: "Haz clic en el botón y busca la carpeta que acabas de crear, dentro de tu carpeta Google Drive, Dropbox u OneDrive. Selecciónala y confirma." },
        { action: "choose-folder" },
        { p: "El navegador pregunta si Weaver puede **ver y editar archivos** en esa carpeta. Haz clic en **Permitir** (a veces dos veces). Weaver solo toca esa carpeta." },
        { tip: "Weaver guarda todo revuelto en la carpeta, así que abrir los archivos no muestra nada legible. Solo quien tenga tu archivo de campaña puede leerlo." },
      ],
    },
    {
      title: "Envía el archivo de campaña a tus jugadores",
      body: [
        { p: "Tus jugadores necesitan un pequeño archivo tuyo. Le dice a su Weaver cuál es tu campaña y cómo llegar a la carpeta." },
        { action: "share-file" },
        { p: "Envía ese archivo a cada jugador como prefieras: chat, correo, un USB. Luego cada jugador:" },
        {
          ol: [
            "Abre Weaver en Chrome o Edge.",
            "Va a **Campañas**, hace clic en **Unirse con un archivo…** y elige tu archivo.",
            "Hace clic en **Elegir la carpeta…** y selecciona la carpeta compartida en su ordenador.",
            "Hace clic en **Nuevo personaje en esta campaña**. Listo.",
          ],
        },
        { tip: "Tus notas de sesión nunca van en este archivo ni en la carpeta. Se quedan en tu ordenador." },
      ],
    },
    {
      title: "Todo listo",
      body: [
        {
          p: "Tu grupo está conectado. Cuando un jugador crea o sube de nivel un personaje, aparece en tu pestaña **Grupo** en pocos minutos. Para verlo enseguida, haz clic en **Sincronizar ahora**.",
        },
        { p: "Si algo parece mal, abre **Ayuda** en el menú: tiene todos los mensajes que Weaver puede mostrar y qué hacer." },
      ],
    },
  ],
  firebase: [
    {
      title: "Lo que necesitas",
      body: [
        {
          p: "Firebase es un servicio gratuito de Google que guarda pequeñas cantidades de datos en internet. Crearás allí tu propio espacio (llamado **proyecto**) para esta campaña.",
        },
        { p: "Tus jugadores no tienen que hacer nada salvo abrir el archivo que les envíes, en cualquier navegador." },
        { ul: ["Unos **10 a 15 minutos**, una vez.", "Una **cuenta de Google** (la de Gmail sirve).", "Sin pagos: el plan gratuito sobra para un grupo. No añadas tarjeta."] },
        { tip: "Deja esta ventana abierta. Irás y vendrás entre Weaver y la web de Firebase. Cada paso dice exactamente dónde hacer clic." },
      ],
    },
    {
      title: "Crea tu proyecto de Firebase",
      body: [
        { action: "open-firebase" },
        {
          ol: [
            "Inicia sesión con tu cuenta de Google si te lo pide.",
            "Haz clic en **Crear un proyecto** (puede decir **Añadir proyecto** o **Comenzar**).",
            "Escribe un nombre, por ejemplo **grupo-del-martes**, acepta los términos y haz clic en **Continuar**.",
            "Cuando pregunte por **Google Analytics**, desactívalo. Haz clic en **Crear proyecto**.",
            "Espera a que diga que el proyecto está listo y haz clic en **Continuar**.",
          ],
        },
        { tip: "Si Firebase te pide elegir un plan, quédate con el gratuito (llamado **Spark**). La web puede aparecer en inglés: los nombres de los botones van entre paréntesis cuando cambian." },
      ],
    },
    {
      title: "Deja entrar a los jugadores sin cuentas",
      body: [
        { p: "Esto permite que el Weaver de cada jugador se conecte solo, sin usuarios ni contraseñas." },
        {
          ol: [
            "En el menú de la izquierda de la web de Firebase, haz clic en **Build** (Compilación) y luego **Authentication** (Autenticación). Si no ves el menú, haz clic en el icono **☰**.",
            "Haz clic en **Get started** (Comenzar).",
            "Abre la pestaña **Sign-in method** (Método de inicio de sesión).",
            "En la lista, haz clic en **Anonymous** (Anónimo).",
            "Actívalo con **Enable** (Habilitar) y haz clic en **Save** (Guardar).",
          ],
        },
      ],
    },
    {
      title: "Crea la base de datos",
      body: [
        { p: "Aquí se guardan la campaña y los personajes." },
        {
          ol: [
            "En el menú de la izquierda, haz clic en **Build** y luego **Firestore Database**.",
            "Haz clic en **Create database** (Crear base de datos).",
            "Elige una ubicación cerca de ti y haz clic en **Next** (Siguiente).",
            "Elige **Start in production mode** (Comenzar en modo de producción) y haz clic en **Create** (Crear). Espera un momento.",
          ],
        },
        { tip: '"Modo de producción" suena a algo serio, pero es la opción segura: nadie puede leer nada hasta que el siguiente paso deje entrar a tu grupo.' },
      ],
    },
    {
      title: "Pega las reglas de protección de Weaver",
      body: [
        { p: "Estas reglas deciden quién puede ver y cambiar las cosas: solo los jugadores que apruebes ven la campaña, y cada jugador solo puede cambiar su propio personaje." },
        { action: "copy-rules" },
        {
          ol: [
            "En Firebase, todavía en **Firestore Database**, abre la pestaña **Rules** (Reglas).",
            "Haz clic dentro del cuadro de texto grande, selecciona todo (**Ctrl+A**, o **Cmd+A** en Mac) y bórralo.",
            "Pega las reglas que copiaste (**Ctrl+V**, o **Cmd+V**).",
            "Haz clic en **Publish** (Publicar).",
          ],
        },
      ],
    },
    {
      title: "Copia los ajustes del proyecto en Weaver",
      body: [
        { p: "Último paso: decirle a Weaver dónde está tu proyecto." },
        {
          ol: [
            "En Firebase, haz clic en el **icono de engranaje ⚙** arriba del menú de la izquierda y luego en **Project settings** (Configuración del proyecto).",
            "Baja hasta **Your apps** (Tus apps) y haz clic en el icono redondo **</>** (Web).",
            "Escribe cualquier apodo, por ejemplo **weaver**. Deja la otra casilla sin marcar. Haz clic en **Register app** (Registrar app).",
            "Firebase muestra un código que empieza por **const firebaseConfig = {**. Selecciona todo ese código y cópialo.",
            "Pégalo en el cuadro de abajo y haz clic en **Conectar**.",
          ],
        },
        { action: "paste-config" },
        { tip: "Este código no es una contraseña: solo dice dónde está tu proyecto. Lo que lo protege son las reglas del paso anterior." },
      ],
    },
    {
      title: "Invita a tus jugadores",
      body: [
        { p: "Tus jugadores se unen con un enlace. Muéstrales el código para que lo lean con la cámara del móvil, o envíales el enlace." },
        { action: "invite" },
        { p: "Luego cada jugador:" },
        {
          ol: [
            "Abre el enlace, en cualquier navegador.",
            "Escribe su nombre y hace clic en **Pedir unirse**.",
            "Te espera. En tu página de campaña aparece un cuadro amarillo **Dispositivos que piden unirse** con su nombre: haz clic en **Aprobar**.",
            "Después, hace clic en **Nuevo personaje en esta campaña**.",
          ],
        },
        { tip: "Aprueba solo nombres que reconozcas. Si otra persona consiguió el enlace, haz clic en **Rechazar** y no verá nada." },
      ],
    },
    {
      title: "Todo listo",
      body: [
        {
          p: "Tu grupo está conectado. Cuando un jugador crea o sube de nivel un personaje, aparece en tu pestaña **Grupo** en pocos minutos. Para verlo enseguida, haz clic en **Sincronizar ahora**.",
        },
        { p: "Si algo parece mal, abre **Ayuda** en el menú: tiene todos los mensajes que Weaver puede mostrar y qué hacer." },
      ],
    },
  ],
  /** Reutiliza los pasos de Firebase de la campaña que sirven tal cual (proyecto, base de datos, ajustes). */
  get personal() {
    const f = this.firebase;
    return [
      {
        title: "Lo que necesitas",
        body: [
          {
            p: "Firebase es un servicio gratuito de Google que guarda pequeñas cantidades de datos en línea. Vas a crear allí un espacio tuyo (llamado **proyecto**).",
          },
          { p: "Weaver guarda allí tus personajes y campañas, cifrados, y todos los dispositivos que conectes quedan al día." },
          { ul: ["Unos **10 minutos**, una vez.", "Una **cuenta de Google** (la de Gmail sirve).", "Sin pagos: el plan gratuito sobra para una persona. No añadas tarjeta."] },
          {
            warn: "Haz esto en **un solo dispositivo**. Tus otros dispositivos se unen al final con un **código de traspaso**. Configurarlo otra vez en otro dispositivo crea un espacio aparte y vacío, que no se sincroniza con este.",
          },
          { tip: "¿Ya usas Firebase en una campaña que diriges? Usa ese mismo proyecto: salta al paso de las reglas y publica las reglas nuevas." },
        ],
      },
      f[1],
      {
        title: "Deja que Weaver entre sin cuenta",
        body: [
          { p: "Esto deja que Weaver se conecte solo, sin usuario ni contraseña." },
          {
            ol: [
              "En el menú de la izquierda del sitio de Firebase, haz clic en **Build** (Compilación) y luego en **Authentication** (Autenticación). Si no ves el menú, haz clic en el icono **☰**.",
              "Haz clic en **Get started** (Comenzar).",
              "Abre la pestaña **Sign-in method** (Método de acceso).",
              "En la lista, haz clic en **Anonymous** (Anónimo).",
              "Activa **Enable** (Habilitar) y haz clic en **Save** (Guardar).",
            ],
          },
        ],
      },
      f[3],
      {
        title: "Pega las reglas de protección de Weaver",
        body: [
          { p: "Estas reglas aseguran que solo tú puedes ver y cambiar tus datos." },
          { action: "copy-rules" as const },
          { tip: "¿Reutilizas el proyecto de tu campaña? Haz este paso igualmente: las reglas tienen ahora una parte para tus dispositivos y, sin ella, Firebase deniega el acceso." },
          {
            ol: [
              "En Firebase, todavía en **Firestore Database**, abre la pestaña **Rules** (Reglas).",
              "Haz clic dentro del cuadro de texto grande, selecciona todo (**Ctrl+A**, o **Cmd+A** en Mac) y bórralo.",
              "Pega las reglas que copiaste (**Ctrl+V**, o **Cmd+V**).",
              "Haz clic en **Publish** (Publicar).",
            ],
          },
        ],
      },
      f[5],
      {
        title: "Añade tus otros dispositivos",
        body: [
          { p: "Este dispositivo está conectado. En cada uno de tus otros dispositivos:" },
          {
            ol: [
              "Aquí, en **Ajustes**, haz clic en **Mostrar mi código de traspaso** y luego en **Copiar**. Envíatelo (por ejemplo por correo o en una app de notas).",
              "En el otro dispositivo, abre Weaver y ve a **Ajustes**, **Sincronizar entre dispositivos**.",
              "Pega el código en **Pega un código de tu otro dispositivo** y haz clic en **Usar este código**.",
            ],
          },
          { warn: "Quien tenga ese código puede leer tus datos sincronizados y actuar como tú. Envíatelo solo a ti." },
          { p: "Los cambios llegan a tus otros dispositivos en cerca de medio minuto mientras Weaver está abierto." },
        ],
      },
    ];
  },
  help: [
    {
      id: "start",
      title: "Primeros pasos",
      body: [
        { p: "Weaver crea personajes para juegos de fantasía de 5.ª edición y te ayuda a jugarlos. Todo se guarda en este navegador, en este ordenador." },
        {
          ol: [
            "Abre **Personajes** y haz clic en **Nuevo personaje**.",
            "Sigue los pasos. Cada uno explica tus opciones, y **Siguiente** te lleva al próximo.",
            "Con todos los pasos hechos, **Jugar** se desbloquea: puntos de golpe, conjuros y descansos.",
          ],
        },
        { warn: "Borrar los datos del navegador borra tus personajes. De vez en cuando, abre **Todos los personajes** y elige **⋯ > Exportar todos** para guardar una copia." },
        { fold: "Imprimir la hoja", body: [{ p: "Abre la pestaña **Hoja** y luego **⋯ > Imprimir la hoja**." }] },
        {
          fold: "Enseñar el personaje a tus amigos",
          body: [
            { p: "**⋯ > Compartir una imagen** hace una imagen para una publicación o una historia. Tú decides a dónde enviarla." },
            { p: "Su **Tapiz** es otra: una franja bordada por cada sesión que juegas." },
          ],
        },
      ],
    },
    {
      id: "campaigns",
      title: "Campañas",
      body: [
        { p: "Una campaña es la partida de tu grupo. El Game Master (GM) la crea; los jugadores se unen." },
        { h: "Si eres el GM" },
        {
          ol: [
            "Haz clic en **Campañas > Nueva campaña**.",
            "En **Reglas**, elige los libros permitidos, el nivel inicial y las reglas de la casa.",
            "Trae a tus jugadores: el tema siguiente explica cómo.",
          ],
        },
        { h: "Si eres jugador" },
        { ol: ["Abre el enlace que te envió tu GM, o elige **Campañas > Unirse con un archivo…**.", "Haz clic en **Nuevo personaje en esta campaña**. Solo ves lo que tu GM permitió."] },
        {
          fold: "Jugar sin conectar",
          body: [{ ol: ["El jugador envía al GM el archivo de su personaje: **⋯ > Exportar a un archivo**.", "El GM lo añade en **Grupo**, con **Añadir archivos de personaje…**."] }],
        },
        {
          fold: "Empezar desde una aventura",
          body: [
            { p: "**Nueva campaña** también ofrece **La campana ahogada**, una aventura corta que viene con Weaver. Si te dieron otra, elige **Una aventura de un archivo…**." },
            { p: "**Buscar campañas en línea…** muestra lo que otros GM compartieron. Weaver también propone añadir los paquetes que la campaña necesita." },
            { p: "Todo está preparado. **Sesiones > Escenas** tiene palabras para leer en voz alta, quién está ahí y el combate a mano." },
          ],
        },
        {
          fold: "Hacer de tu campaña una aventura",
          body: [
            { p: "Abre el menú **⋯** de la campaña y elige **Hacer de ella una aventura**. Así otros también pueden jugarla." },
            { p: "Elige si va solo el mundo o también sus héroes. Weaver pregunta antes a cada jugador por su héroe." },
            { p: "Guárdala en un archivo, o elige **Compartir en línea…** para ofrecerla a todos los GM." },
          ],
        },
      ],
    },
    {
      id: "connect",
      title: "Conectar tu grupo",
      body: [
        { p: "Hay dos maneras, y solo el GM las configura." },
        { h: "En la misma sala" },
        {
          ol: [
            "En la primera página de la campaña, el GM hace clic en **Abrir la mesa de hoy**.",
            "Cada jugador escanea el código de esa pantalla con la cámara del móvil.",
            "El GM escanea el código que le sale a cada jugador.",
          ],
        },
        { p: "Desde ese momento todas las pantallas siguen la partida: tiradas, puntos de golpe, turnos y mapas." },
        {
          fold: "Qué hace falta",
          body: [
            {
              ul: [
                "Todos en el mismo wifi. El punto de acceso de un móvil también sirve.",
                "Nada de internet: nada pasa por ahí. La mesa termina cuando la cierras.",
                "La web, si usas Linux: la aplicación de escritorio aún no puede hacerlo ahí.",
              ],
            },
          ],
        },
        { h: "Desde cualquier lugar" },
        { p: "Los personajes y los cambios de reglas viajan solos, sin intercambiar archivos. Abre tu campaña, elige una de estas opciones en **Conectar el grupo**, y se abre una guía." },
        {
          table: {
            head: ["", "Carpeta compartida", "Firebase"],
            rows: [
              ["Mejor cuando", "Todos usan Chrome o Edge, y tienes Google Drive, Dropbox u OneDrive", "Alguien usa Firefox, Safari o un móvil, o quieres que sea fácil para los jugadores"],
              ["Tiempo", "Unos 5 minutos", "Unos 10 a 15 minutos"],
              ["Qué hacen los jugadores", "Abren tu archivo y eligen la carpeta una vez", "Abren tu archivo, escriben su nombre y esperan tu aprobación"],
              ["Coste", "Gratis", "Gratis"],
            ],
          },
        },
        {
          fold: "Ver los tratos de tus jugadores",
          body: [
            { p: "Con el grupo conectado, te enteras de lo que compraron, vendieron o se dieron entre ellos, y del precio habitual cuando pagaron menos." },
            { p: "La lista está en **Resumen > Tratos y cambios**, con las monedas y los objetos cambiados a mano." },
          ],
        },
      ],
    },
    {
      id: "calendar",
      title: "Acordar una fecha",
      body: [
        { p: "El **Calendario** de una campaña muestra las sesiones programadas y ayuda a encontrar una fecha. Cada persona lo ve en su zona horaria." },
        { h: "El GM pregunta" },
        {
          ol: [
            "Haz clic en **Preguntar cuándo pueden jugar todos**.",
            "Elige las fechas, las horas y la duración.",
            "Marca tus horarios. Las sesiones ya programadas aparecen junto a las horas.",
            "Haz clic en **Preguntar a los jugadores**.",
          ],
        },
        { h: "Todos responden" },
        {
          ul: [
            "Marca las horas en que estás libre u ocupado, o elige **Proponer** y haz clic en la hora de inicio.",
            "Vota a favor o en contra de cada fecha propuesta. Mientras estés ocupado a esa hora, tu voto a favor cuenta como en contra.",
          ],
        },
        { h: "El GM programa" },
        { p: "Haz clic en **Programar** junto a una fecha. Aparece en el calendario de todos." },
        { fold: "Por qué una fecha no es válida", body: [{ p: "Alguien votó en contra, o está ocupado a esa hora. Sigue en la lista, con el motivo." }] },
        {
          fold: "Poner una sesión en tu propio calendario",
          body: [
            { p: "Elige su día y haz clic en **Añadir a tu calendario**: **Google Calendar**, o un **Archivo de calendario (.ics)** para Apple Calendar, Outlook y otros." },
            { p: "Es una copia: vuelve a añadirla si la sesión cambia de fecha." },
          ],
        },
      ],
    },
    {
      id: "world",
      title: "Tu mundo (para GMs)",
      body: [
        { p: "En la pestaña **Mundo** de una campaña escribes las personas, lugares y notas de tu historia, y decides qué ven tus jugadores." },
        {
          ol: [
            "La primera vez, haz clic en **Empezar con tipos sugeridos**.",
            "Haz clic en **+ Nueva entrada…**, elige un tipo y rellena sus campos.",
            "Todas las entradas empiezan **ocultas**. Haz clic en el **ojo** junto al nombre para revelarla a todos.",
          ],
        },
        {
          fold: "Revelar solo una parte, o solo a algunos",
          body: [
            {
              ul: [
                "Cada campo tiene su propio ojo: revela el nombre de un PNJ pero mantén sus **Secretos** ocultos.",
                "Haz clic en la etiqueta junto al ojo para revelar solo a **algunos personajes**.",
                "O elige **Cuando…**: en un **hito de la historia** que activas, un número de sesión, o con el nivel o el rol de un personaje.",
                "**Ver como** muestra exactamente qué ve el jugador de un personaje.",
                "**Ocultar todo** oculta el mundo entero y todos los documentos a los jugadores mientras preparas.",
              ],
            },
          ],
        },
        {
          fold: "Roles de los personajes",
          body: [
            { p: "Son cosas como lugar de origen o facción, en la pestaña **Reglas**. Los jugadores eligen los suyos, o los defines tú." },
            { p: "Después puedes revelar entradas solo, por ejemplo, a miembros de un culto." },
          ],
        },
        {
          fold: "Tus propios tipos de entradas",
          body: [{ p: "El botón tras los tipos crea otros nuevos, y puedes renombrar los que tienes. Un tipo puede ser subtipo de otro: los Distritos son un tipo de Lugares." }],
        },
        {
          fold: "Juntar entradas",
          body: [
            {
              ul: [
                "El **+** junto a una entrada crea una dentro, como una taberna en una ciudad. También puedes arrastrar una sobre otra.",
                'Las **Relaciones** las unen: "trabaja para", "aliado de".',
                "La vista **Relaciones** dibuja toda la red. Haz doble clic en una entrada y luego pulsa otra para relacionarlas.",
              ],
            },
          ],
        },
        {
          fold: "Mapas",
          body: [
            {
              ul: [
                "Dale una imagen a una entrada y ábrela en **Mapas**. El botón de pantalla completa ocupa toda la ventana.",
                "Las herramientas de la izquierda ponen marcadores, dibujan regiones y rutas, escriben texto, pintan la niebla de guerra y miden.",
                "**Ajustes** en el panel lateral tiene la escala, una cuadrícula de combate, niveles (pisos) y el mapa donde ocurre el combate.",
                "Cada marcador, región, ruta y texto puede ocultarse por separado.",
                "**Mostrar a jugadores** abre el mapa en sus dispositivos.",
              ],
            },
          ],
        },
        {
          fold: "Preparar un combate",
          body: [{ p: "En **Combate**, **Nuevo combate** prepara uno con antelación. El botón de reproducir lo carga cuando empieza; hasta entonces, los jugadores no ven nada de él." }],
        },
        {
          fold: "Combatir en un mapa",
          body: [
            {
              ul: [
                "**Mapa de combate** en **Combate** abre la pelea en un mapa de tu mundo, o en una cuadrícula vacía.",
                "Los jugadores lo abren desde **Jugar**. En su turno arrastran su ficha, tocan a quien golpean, ponen el **Área** de un conjuro y envían el daño.",
                "Cuenta cuando haces clic en **Aceptar**. Toca antes un nombre para la mitad o nada.",
                "Los **Ajustes** del panel lateral del mapa dicen cuándo pueden moverse los jugadores.",
              ],
            },
          ],
        },
        {
          fold: "Sonidos y música",
          body: [
            {
              ul: [
                "En **Sonido**, elige una escena (una taberna, una tormenta en el mar) y pulsa **Reproducir**.",
                "Ajusta la cantidad de cada sonido y su volumen.",
                "Añade sonidos y música, también **de este dispositivo**.",
                "Suena solo en tu dispositivo y sigue mientras usas el resto de Weaver. El botón de la nota musical cambia la escena o la para.",
              ],
            },
          ],
        },
      ],
    },
    {
      id: "solo",
      title: "Jugar sin GM",
      body: [
        { p: "Weaver puede responder por el mundo mientras juegas con los héroes, solo o en grupo." },
        {
          ol: [
            "En **Campañas**, elige **Jugar sin GM**. Empieza de cero, o con una aventura.",
            "Elige **Crear un héroe**, o trae uno que ya tengas.",
            "Usa **Saca una escena** y juégala: di qué hacen tus héroes, y tira los dados en sus fichas.",
          ],
        },
        { warn: "Las escenas de una aventura lista tienen notas para el GM. Abre **Qué hay en ella** solo después de haber estado allí." },
        { fold: "Cuando solo un GM podría saberlo", body: [{ p: "Usa **Pregunta al oráculo** con una pregunta de sí o no, y di qué tan probable es un sí. A veces la respuesta trae un giro." }] },
        { fold: "Cuando no tienes ideas", body: [{ p: "Saca **Una idea**, **Alguien** a quien conocer, **Un giro**, o **Un combate** que el grupo aguante." }] },
        {
          fold: "El villano",
          body: [{ p: "**Un villano** tiene un plan que nadie puede leer. Avanza solo a medida que las escenas llevan tiempo. Cada vez que lo estropees, haz clic en **Nos interpusimos**." }],
        },
        { fold: "Combates", body: [{ p: "Haz clic en **Tirar su turno** en un enemigo: elige un objetivo, va hasta allí en el mapa de combate y tira. Nada cuenta hasta que lo aceptas." }] },
        { fold: "Terminar una sesión", body: [{ p: "**Terminar la sesión** escribe lo que pasó en **Sesiones** y te da una página en blanco." }] },
        { fold: "Usar tus propias tablas", body: [{ p: "Las tablas aleatorias de escenas, gente, giros o ideas se usan en lugar de las de Weaver. Pueden ser tuyas, o de un paquete." }] },
        { fold: "Jugar así una campaña que ya tienes", body: [{ p: "Marca **Se juega sin GM** en sus **Reglas**." }] },
      ],
    },
    {
      id: "vow",
      title: "Otro juego: Vow and Thread",
      body: [
        {
          p: "**Vow and Thread** es un pequeño juego sobre promesas, hecho para jugar solo o sin GM. Tu héroe hace un voto (vow), se ata un hilo rojo (thread) a la muñeca y parte. Por ahora, los textos del juego están en inglés.",
        },
        { h: "El comienzo más rápido" },
        { p: "En **Campañas**, elige **Jugar sin GM**, y luego **The Silent Well**. Hay dos héroes listos." },
        { h: "Tu propio héroe" },
        { p: "Haz clic en **Nuevo personaje**, y luego en **Vow and Thread**. Escribe una línea sobre quién es, y elige cinco números y tres talentos." },
        { fold: "Votos", body: [{ p: "En **Vows**, haz clic en **Nuevo** y promete algo. Cada vez que venzas lo que está en el camino, **A step closer** lo marca." }] },
        {
          fold: "Cuando es arriesgado",
          body: [
            { p: "Elige la tirada que encaje. Tu dado y un número tienen que superar otros dos dados, uno a uno:" },
            { ul: ["Los dos: un éxito pleno.", "Uno: te cuesta algo.", "Ninguno: problemas."] },
          ],
        },
        { fold: "Momentum", body: [{ p: "**Momentum** es la suerte que llevas reunida. Cuando supera los dados que tú no superaste, puedes gastarla toda." }] },
        { fold: "Las hojas de tus héroes", body: [{ p: "**Tus héroes**, en la página de una historia, abre la hoja de cada héroe y te trae de vuelta." }] },
      ],
    },
    {
      id: "rules",
      title: "Tus propias reglas (Taller)",
      body: [
        { p: "En el **Taller**, **Nuevas reglas** crea reglas que tus personajes pueden usar. Después aparecen al pulsar **Nuevo personaje**." },
        { h: "Cambiar unas reglas" },
        {
          ul: [
            "Elige las reglas de base: 5.ª Edición, o unas tuyas. Todos sus paquetes siguen funcionando.",
            "Añade tus subclases, conjuros y objetos encima.",
            "Elige de dónde vienen los aumentos de característica.",
          ],
        },
        { h: "Tu propio sistema" },
        {
          ol: [
            "Empieza de una forma: un d20, 2d6, porcentual, reservas de dados, la historia primero, en blanco y más.",
            "En **Inicio**, haz clic en piezas ya hechas para añadirlas: vida, magia, clases, un reloj de peligro, una nave…",
            "Cambia cualquier parte en las demás pestañas. **Pruébalo** muestra la hoja terminada mientras tanto.",
          ],
        },
        { p: "Cualquiera puede escribir paquetes para tu sistema, como expansiones." },
        {
          fold: "Fórmulas",
          body: [
            {
              ul: [
                "Hacen que unos números dependan de otros: 10 + @agility.",
                "**Insertar…** muestra todo lo que pueden usar, y el resultado sale debajo.",
                "Las tiradas pueden gastar y cambiar contadores, y las opciones pueden tener precio y requisitos.",
              ],
            },
          ],
        },
        {
          fold: "Guardar y deshacer",
          body: [
            { p: "Todo lo que escribes se guarda solo al cabo de un momento. Una entrada con errores espera a que estén corregidos." },
            { p: "**Deshacer cambios** devuelve cómo estaba al abrirla." },
          ],
        },
        { fold: "Compartir tu paquete", body: [{ p: "En **Comprobar y exportar**, elige **Compartir en línea…**. Lo revisa alguien de Weaver y después todos lo encuentran en **Paquetes**." }] },
        {
          fold: "Ayuda del asistente",
          body: [{ p: "El botón **Asistente** diseña paquetes, reglas y entradas contigo. Nada cambia hasta que lo aplicas, y solo puede cambiar tus propios paquetes del Taller." }],
        },
      ],
    },
    {
      id: "devices",
      title: "Usar Weaver en otro ordenador o móvil",
      body: [
        { p: "Tus personajes viven en un dispositivo. Hay tres maneras de tenerlos en los demás." },
        { h: "Firebase (recomendado)" },
        { p: "Funciona en cualquier navegador y en el móvil." },
        {
          ol: [
            "En **un** dispositivo, configúralo en **Ajustes > Sincronizar entre dispositivos**.",
            "En cada uno de los demás, abre la misma página y pega el **código de traspaso** del primero. No repitas allí la configuración, o tendrá su propio espacio vacío.",
          ],
        },
        { h: "Carpeta de sincronización" },
        {
          ol: [
            "En **Ajustes > Sincronizar entre dispositivos**, elige una carpeta que Google Drive, Dropbox u OneDrive mantenga al día.",
            "Elige la misma carpeta en tus otros dispositivos. Tus personajes y campañas te siguen.",
          ],
        },
        { p: "Esta carpeta es solo tuya: nunca la compartas." },
        { h: "A mano" },
        {
          ol: [
            "**Exportar todos** en el dispositivo antiguo, **Importar archivo** en el nuevo.",
            "Para campañas conectadas, copia también tu **código de traspaso**, en **Ajustes > Sincronizar entre dispositivos**.",
          ],
        },
        { warn: "El código de traspaso permite que un dispositivo actúe como tú en tus campañas. Pégalo solo en tus dispositivos. Nunca se lo envíes a nadie, ni siquiera a tu GM." },
        { fold: "¿El código de Firebase es secreto?", body: [{ p: "No. El código que pegas al configurarlo no es secreto; el código de traspaso sí." }] },
      ],
    },
    {
      id: "problems",
      title: "Si algo sale mal",
      body: [
        { p: "Busca el mensaje que te muestra Weaver:" },
        {
          table: {
            head: ["Mensaje", "Qué hacer"],
            rows: [
              ['"El inicio de sesión anónimo está desactivado…"', "En Firebase: **Build > Authentication > Sign-in method > Anonymous > Enable > Save**."],
              ['"No hay base de datos Firestore…"', "En Firebase: **Build > Firestore Database > Create database**."],
              [
                '"…no se pueden leer con la clave de este dispositivo"',
                "Este dispositivo se configuró por separado. Copia el código de traspaso de un dispositivo que ya sincroniza y pégalo aquí (Ajustes).",
              ],
              ['"Firebase denegó el acceso…"', "Faltan las reglas de protección. Abre otra vez la guía y repite el paso de las **reglas**."],
              [
                '"Este Firebase ya está conectado"',
                "Alguien configuró este proyecto antes. Si fuiste tú, en otro dispositivo, cancela y pega aquí el código de traspaso de ese dispositivo (Ajustes). Si fue otra persona, habla antes con ella.",
              ],
              ['"…pertenece a otro dispositivo"', "Estás en otro ordenador, no el que conectó la campaña. Copia el código de traspaso de ese ordenador (Ajustes)."],
              ['"…agotó la cuota gratuita de hoy"', "Raro. Espera a mañana; sigue solo."],
              ['"Este navegador no puede usar carpetas"', "Usa Chrome o Edge, la aplicación de escritorio, o conecta con Firebase."],
              ["Un botón **Volver a conectar**", "El navegador olvidó el permiso tras reiniciarse. Haz clic y permite."],
              ['"Elegir la carpeta…" (jugador)', "Elige la carpeta compartida. ¿No la encuentras? En Google Drive u OneDrive, añade primero un acceso directo (mira la guía)."],
              ['"Esperando a que tu GM apruebe…" (jugador)', "Tu GM tiene que hacer clic en **Aprobar** en su página de campaña."],
              ['"…se cambió desde otro dispositivo" (GM)', "Si ese jugador cambió de dispositivo o borró su navegador, haz clic en **Aceptar este cambio**. Si no, ignóralo: tu copia se queda."],
              [
                '"…se envió primero desde otro dispositivo" (jugador)',
                "Pide a tu GM que haga clic en el icono de **desbloquear** en la fila de tu personaje en **Grupo**, o copia tu código de traspaso del dispositivo antiguo.",
              ],
              ['"Las reglas … no vienen de tu GM" (jugador)', "Otra persona cambió la campaña. Weaver lo ignoró. Avisa a tu GM."],
            ],
          },
        },
      ],
    },
    {
      id: "privacy",
      title: "Privacidad",
      body: [
        {
          ul: [
            "Weaver no tiene servidor y no recoge nada. Tus datos se quedan en tus dispositivos.",
            "Si conectas o sincronizas, van también a la carpeta o proyecto de Firebase que elijas. Ese almacenamiento es tuyo, bajo los términos de la empresa que lo gestiona.",
            "Lo que Weaver pone ahí va revuelto: quien mire la carpeta o Firebase no puede leerlo.",
            "Cada parte lleva la marca de quien la escribió, así que nadie puede hacerse pasar por el GM ni sustituir el personaje de otro.",
            "Tus notas de sesión, tus libros y tus ajustes nunca se envían a tu grupo.",
          ],
        },
      ],
    },
  ],
};

export default es;
