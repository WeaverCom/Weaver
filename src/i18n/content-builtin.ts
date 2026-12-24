/**
 * Built-in translations of the core character options: names (by English name, so they also apply to
 * the same option in other packs) and Weaver's own short descriptions (by English text). Unofficial:
 * names follow the Portuguese and Spanish rulebooks where we know them.
 */
type Lang = "pt" | "es";

export const BUILTIN_NAMES: Record<Lang, Record<string, string>> = {
  pt: {
    // Classes
    Barbarian: "Bárbaro",
    Bard: "Bardo",
    Cleric: "Clérigo",
    Druid: "Druida",
    Fighter: "Guerreiro",
    Monk: "Monge",
    Paladin: "Paladino",
    Ranger: "Patrulheiro",
    Rogue: "Ladino",
    Sorcerer: "Feiticeiro",
    Warlock: "Bruxo",
    Wizard: "Mago",
    Artificer: "Artífice",
    // Subclasses
    "Path of the Berserker": "Caminho do Berserker",
    "College of Lore": "Colégio do Conhecimento",
    "Life Domain": "Domínio da Vida",
    "Circle of the Land": "Círculo da Terra",
    Champion: "Campeão",
    "Warrior of the Open Hand": "Guerreiro da Mão Aberta",
    "Way of the Open Hand": "Caminho da Mão Aberta",
    "Oath of Devotion": "Juramento de Devoção",
    Hunter: "Caçador",
    Thief: "Gatuno",
    "Draconic Sorcery": "Feitiçaria Dracónica",
    "Draconic Bloodline": "Linhagem Dracónica",
    "Fiend Patron": "Patrono Corruptor",
    "The Fiend": "O Corruptor",
    Evoker: "Evocador",
    "School of Evocation": "Escola de Evocação",
    // Species and lineages
    Dragonborn: "Draconato",
    Dwarf: "Anão",
    Elf: "Elfo",
    Gnome: "Gnomo",
    Goliath: "Golias",
    Halfling: "Halfling",
    Human: "Humano",
    Orc: "Orc",
    Tiefling: "Tiefling",
    "Half-Elf": "Meio-Elfo",
    "Half-Orc": "Meio-Orc",
    "Hill Dwarf": "Anão da Colina",
    "High Elf": "Alto Elfo",
    "Rock Gnome": "Gnomo das Rochas",
    "Lightfoot Halfling": "Halfling Pés-Leves",
    "Elven Lineage: Drow": "Linhagem Élfica: Drow",
    "Elven Lineage: High Elf": "Linhagem Élfica: Alto Elfo",
    "Elven Lineage: Wood Elf": "Linhagem Élfica: Elfo da Floresta",
    "Gnomish Lineage: Forest Gnome": "Linhagem Gnómica: Gnomo da Floresta",
    "Gnomish Lineage: Rock Gnome": "Linhagem Gnómica: Gnomo das Rochas",
    "Fiendish Legacy: Abyssal": "Legado Ínfero: Abissal",
    "Fiendish Legacy: Chthonic": "Legado Ínfero: Ctónico",
    "Fiendish Legacy: Infernal": "Legado Ínfero: Infernal",
    "Draconic Ancestor: Black": "Ancestral Dracónico: Negro",
    "Draconic Ancestor: Blue": "Ancestral Dracónico: Azul",
    "Draconic Ancestor: Brass": "Ancestral Dracónico: Latão",
    "Draconic Ancestor: Bronze": "Ancestral Dracónico: Bronze",
    "Draconic Ancestor: Copper": "Ancestral Dracónico: Cobre",
    "Draconic Ancestor: Gold": "Ancestral Dracónico: Ouro",
    "Draconic Ancestor: Green": "Ancestral Dracónico: Verde",
    "Draconic Ancestor: Red": "Ancestral Dracónico: Vermelho",
    "Draconic Ancestor: Silver": "Ancestral Dracónico: Prata",
    "Draconic Ancestor: White": "Ancestral Dracónico: Branco",
    "Giant Ancestry: Cloud's Jaunt": "Ascendência Gigante: Passeio das Nuvens",
    "Giant Ancestry: Fire's Burn": "Ascendência Gigante: Queimadura do Fogo",
    "Giant Ancestry: Frost's Chill": "Ascendência Gigante: Frio da Geada",
    "Giant Ancestry: Hill's Tumble": "Ascendência Gigante: Derrube da Colina",
    "Giant Ancestry: Stone's Endurance": "Ascendência Gigante: Resistência da Pedra",
    "Giant Ancestry: Storm's Thunder": "Ascendência Gigante: Trovão da Tempestade",
    // Backgrounds
    Acolyte: "Acólito",
    Criminal: "Criminoso",
    Sage: "Sábio",
    Soldier: "Soldado",
    // Common traits and features
    Darkvision: "Visão no Escuro",
    Rage: "Fúria",
    Spellcasting: "Conjuração",
    "Unarmored Defense": "Defesa Sem Armadura",
    "Weapon Mastery": "Maestria com Armas",
    "Fighting Style": "Estilo de Luta",
    "Second Wind": "Retomar o Fôlego",
    "Sneak Attack": "Ataque Furtivo",
    Expertise: "Especialização",
    "Ability Score Improvement": "Melhoria de Atributo",
    "Extra Attack": "Ataque Extra",
    "Epic Boon": "Dádiva Épica",
    // Languages
    Common: "Comum",
    "Common Sign Language": "Língua Gestual Comum",
    Draconic: "Dracónico",
    Dwarvish: "Anão",
    Elvish: "Élfico",
    Giant: "Gigante",
    Gnomish: "Gnómico",
    Goblin: "Goblin",
    Abyssal: "Abissal",
    Celestial: "Celestial",
    "Deep Speech": "Fala Profunda",
    Infernal: "Infernal",
    Primordial: "Primordial",
    Sylvan: "Silvestre",
    "Thieves' Cant": "Gíria dos Ladrões",
    Undercommon: "Subcomum",
    Druidic: "Druídico",
  },
  es: {
    Barbarian: "Bárbaro",
    Bard: "Bardo",
    Cleric: "Clérigo",
    Druid: "Druida",
    Fighter: "Guerrero",
    Monk: "Monje",
    Paladin: "Paladín",
    Ranger: "Explorador",
    Rogue: "Pícaro",
    Sorcerer: "Hechicero",
    Warlock: "Brujo",
    Wizard: "Mago",
    Artificer: "Artífice",
    "Path of the Berserker": "Senda del Berserker",
    "College of Lore": "Colegio del Conocimiento",
    "Life Domain": "Dominio de la Vida",
    "Circle of the Land": "Círculo de la Tierra",
    Champion: "Campeón",
    "Warrior of the Open Hand": "Guerrero de la Mano Abierta",
    "Way of the Open Hand": "Camino de la Mano Abierta",
    "Oath of Devotion": "Juramento de Devoción",
    Hunter: "Cazador",
    Thief: "Ladrón",
    "Draconic Sorcery": "Hechicería Dracónica",
    "Draconic Bloodline": "Linaje Dracónico",
    "Fiend Patron": "Patrón Infernal",
    "The Fiend": "El Infernal",
    Evoker: "Evocador",
    "School of Evocation": "Escuela de Evocación",
    Dragonborn: "Dracónido",
    Dwarf: "Enano",
    Elf: "Elfo",
    Gnome: "Gnomo",
    Goliath: "Goliat",
    Halfling: "Mediano",
    Human: "Humano",
    Orc: "Orco",
    Tiefling: "Tiflin",
    "Half-Elf": "Semielfo",
    "Half-Orc": "Semiorco",
    "Hill Dwarf": "Enano de las colinas",
    "High Elf": "Alto elfo",
    "Rock Gnome": "Gnomo de las rocas",
    "Lightfoot Halfling": "Mediano piesligeros",
    "Elven Lineage: Drow": "Linaje élfico: Drow",
    "Elven Lineage: High Elf": "Linaje élfico: Alto elfo",
    "Elven Lineage: Wood Elf": "Linaje élfico: Elfo de los bosques",
    "Gnomish Lineage: Forest Gnome": "Linaje gnómico: Gnomo de los bosques",
    "Gnomish Lineage: Rock Gnome": "Linaje gnómico: Gnomo de las rocas",
    "Fiendish Legacy: Abyssal": "Legado infernal: Abisal",
    "Fiendish Legacy: Chthonic": "Legado infernal: Ctónico",
    "Fiendish Legacy: Infernal": "Legado infernal: Infernal",
    "Draconic Ancestor: Black": "Ancestro dracónico: Negro",
    "Draconic Ancestor: Blue": "Ancestro dracónico: Azul",
    "Draconic Ancestor: Brass": "Ancestro dracónico: Latón",
    "Draconic Ancestor: Bronze": "Ancestro dracónico: Bronce",
    "Draconic Ancestor: Copper": "Ancestro dracónico: Cobre",
    "Draconic Ancestor: Gold": "Ancestro dracónico: Oro",
    "Draconic Ancestor: Green": "Ancestro dracónico: Verde",
    "Draconic Ancestor: Red": "Ancestro dracónico: Rojo",
    "Draconic Ancestor: Silver": "Ancestro dracónico: Plata",
    "Draconic Ancestor: White": "Ancestro dracónico: Blanco",
    "Giant Ancestry: Cloud's Jaunt": "Ascendencia gigante: Paseo de las nubes",
    "Giant Ancestry: Fire's Burn": "Ascendencia gigante: Quemadura del fuego",
    "Giant Ancestry: Frost's Chill": "Ascendencia gigante: Frío de la escarcha",
    "Giant Ancestry: Hill's Tumble": "Ascendencia gigante: Derribo de las colinas",
    "Giant Ancestry: Stone's Endurance": "Ascendencia gigante: Aguante de la piedra",
    "Giant Ancestry: Storm's Thunder": "Ascendencia gigante: Trueno de la tormenta",
    Acolyte: "Acólito",
    Criminal: "Criminal",
    Sage: "Sabio",
    Soldier: "Soldado",
    Darkvision: "Visión en la oscuridad",
    Rage: "Furia",
    Spellcasting: "Lanzamiento de conjuros",
    "Unarmored Defense": "Defensa sin armadura",
    "Weapon Mastery": "Maestría con armas",
    "Fighting Style": "Estilo de combate",
    "Second Wind": "Tomar aliento",
    "Sneak Attack": "Ataque furtivo",
    Expertise: "Pericia",
    "Ability Score Improvement": "Mejora de característica",
    "Extra Attack": "Ataque extra",
    "Epic Boon": "Don épico",
    // Languages
    Common: "Común",
    "Common Sign Language": "Lengua de signos común",
    Draconic: "Dracónico",
    Dwarvish: "Enano",
    Elvish: "Élfico",
    Giant: "Gigante",
    Gnomish: "Gnómico",
    Goblin: "Goblin",
    Abyssal: "Abisal",
    Celestial: "Celestial",
    "Deep Speech": "Habla profunda",
    Infernal: "Infernal",
    Primordial: "Primordial",
    Sylvan: "Silvano",
    "Thieves' Cant": "Jerga de ladrones",
    Undercommon: "Infracomún",
    Druidic: "Druídico",
  },
};

export const BUILTIN_SUMMARIES: Record<Lang, Record<string, string>> = {
  pt: {
    "A fierce warrior who enters a Rage to hit harder and take less damage. Simple to play and very tough.":
      "Um guerreiro feroz que entra em Fúria para bater com mais força e sofrer menos dano. Simples de jogar e muito resistente.",
    "A performer whose music is magic. Helps allies, hinders enemies, and is good at nearly every skill.":
      "Um artista cuja música é magia. Ajuda aliados, atrapalha inimigos e é bom em quase todas as perícias.",
    "A servant of a god who channels divine power. The best healer, with strong support and protective spells.":
      "Um servo de um deus que canaliza poder divino. O melhor curandeiro, com magias fortes de apoio e proteção.",
    "A guardian of nature who casts primal magic and can turn into animals. Flexible and great at control.":
      "Um guardião da natureza que lança magia primordial e se transforma em animais. Versátil e ótimo a controlar o combate.",
    "A trained expert with weapons and armor. Straightforward, durable and reliable: a great first class.":
      "Um especialista treinado em armas e armaduras. Direto, resistente e fiável: uma ótima primeira classe.",
    "A martial artist who fights with fists and focus. Very fast, hits many times, and avoids danger.":
      "Um artista marcial que luta com os punhos e a concentração. Muito rápido, ataca muitas vezes e evita o perigo.",
    "A holy knight bound by an oath. Heavy armor, healing touch, and smites that add big bursts of damage.":
      "Um cavaleiro sagrado preso a um juramento. Armadura pesada, toque curativo e golpes divinos com grandes picos de dano.",
    "A hunter and wilderness expert. Good with a bow or two weapons, with some nature magic for tracking and support.":
      "Um caçador e perito da natureza selvagem. Bom com arco ou duas armas, com alguma magia natural para rastrear e apoiar.",
    "A sneaky specialist. Deals big damage with Sneak Attack, slips away from danger, and is the best at skills.":
      "Um especialista furtivo. Causa muito dano com o Ataque Furtivo, escapa do perigo e é o melhor em perícias.",
    "A born spellcaster with magic in the blood. Fewer spells, but you can bend them with Metamagic.": "Um conjurador nato com magia no sangue. Menos magias, mas pode moldá-las com Metamagia.",
    "A spellcaster who made a pact with a powerful being. Few spell slots that come back fast, and a strong magic blast.":
      "Um conjurador que fez um pacto com um ser poderoso. Poucos espaços de magia que voltam depressa, e uma rajada mágica forte.",
    "A scholar of magic with the biggest spell list. Fragile, but can prepare the right spell for almost any problem.":
      "Um estudioso da magia com a maior lista de magias. Frágil, mas consegue preparar a magia certa para quase qualquer problema.",
    "Rage harder and attack more. The simplest, most aggressive Barbarian.": "Fúria mais intensa e mais ataques. O Bárbaro mais simples e agressivo.",
    "Learn spells from any class and cut enemies down with words. A Bard who knows a little of everything.":
      "Aprende magias de qualquer classe e derruba inimigos com palavras. Um Bardo que sabe um pouco de tudo.",
    "The healer's path: your healing spells restore much more. Ideal if you want to keep the party standing.":
      "O caminho do curandeiro: as suas magias de cura recuperam muito mais. Ideal para manter o grupo de pé.",
    "A spell-focused Druid drawing on a land you love. More spells and ways to recover your magic.":
      "Um Druida focado em magia, ligado a uma terra que ama. Mais magias e formas de recuperar a magia.",
    "Hit critical blows more often and stay tough. The easiest Fighter to play.": "Acerta golpes críticos com mais frequência e aguenta muito. O Guerreiro mais fácil de jogar.",
    "Knock enemies prone, push them away, and stop them reacting with your strikes.": "Derruba inimigos, empurra-os e impede-os de reagir com os seus golpes.",
    "The classic shining knight: honest, protective, and backed by holy light.": "O clássico cavaleiro reluzente: honesto, protetor e apoiado pela luz sagrada.",
    "A Ranger who specialises in taking down dangerous foes, alone or in groups.": "Um Patrulheiro especializado em abater inimigos perigosos, sozinhos ou em grupo.",
    "A nimble burglar who uses items quickly, climbs fast, and makes the most of every turn.": "Um ladrão ágil que usa objetos depressa, escala com rapidez e aproveita cada turno.",
    "Your magic comes from a dragon. Tougher than other Sorcerers, with stronger elemental spells and eventually wings.":
      "A sua magia vem de um dragão. Mais resistente que outros Feiticeiros, com magias elementais mais fortes e, mais tarde, asas.",
    "Your pact is with a demon or devil. Gain temporary hit points as foes fall, and fiery spells.":
      "O seu pacto é com um demónio ou diabo. Ganha pontos de vida temporários quando os inimigos caem, e magias de fogo.",
    "A Wizard who specialises in destructive spells like Fireball, and can shape them to spare allies.":
      "Um Mago especializado em magias destrutivas como Bola de Fogo, que as molda para poupar aliados.",
    "Proud folk descended from dragons. You breathe a blast of elemental energy and shrug off that same element.":
      "Um povo orgulhoso descendente de dragões. Sopra uma rajada de energia elemental e resiste a esse mesmo elemento.",
    "Sturdy, stubborn folk shaped by stone. Very hard to kill, resistant to poison, and good at seeing in the dark.":
      "Um povo robusto e teimoso, moldado pela pedra. Muito difícil de matar, resistente a veneno e vê bem no escuro.",
    "Graceful, long-lived folk touched by the Feywild. Keen senses, hard to charm, and you don't need to sleep.":
      "Um povo gracioso e longevo, tocado pela Agrestia das Fadas. Sentidos apurados, difícil de enfeitiçar, e não precisa de dormir.",
    "Small, curious and clever. Your quick mind resists magic that tries to affect it.": "Pequeno, curioso e esperto. A sua mente rápida resiste à magia que a tenta afetar.",
    "Towering folk with giant ancestors. Big, strong, and able to call on a giant's power for a short burst.":
      "Um povo altíssimo com antepassados gigantes. Grande, forte e capaz de invocar por momentos o poder de um gigante.",
    "Small, cheerful and surprisingly lucky. You can reroll bad luck and slip past bigger creatures.":
      "Pequeno, alegre e surpreendentemente sortudo. Pode repetir lançamentos de azar e passar por entre criaturas maiores.",
    "Adaptable and ambitious, found everywhere. Humans are a good fit for any class.": "Adaptáveis e ambiciosos, estão em todo o lado. Os humanos encaixam bem em qualquer classe.",
    "Tough, relentless folk. When you'd drop to 0 hit points you can stay standing, and you can surge forward in a fight.":
      "Um povo duro e implacável. Quando cairia a 0 pontos de vida pode ficar de pé, e consegue avançar de rompante em combate.",
    "Folk with a fiendish heritage they didn't choose. Some innate magic and resistance to one kind of harm.":
      "Um povo com uma herança ínfera que não escolheu. Alguma magia inata e resistência a um tipo de dano.",
    "Part human, part elf, at home in both worlds. Charming, versatile, and good with people.": "Meio humano, meio elfo, em casa nos dois mundos. Encantador, versátil e bom com as pessoas.",
    "Part human, part orc, strong and fierce. Hard to put down, and your critical hits land extra hard.":
      "Meio humano, meio orc, forte e feroz. Difícil de derrubar, e os seus golpes críticos acertam com ainda mais força.",
    "You served in a temple. Good at religion and at reading people's intentions.": "Serviu num templo. Bom em religião e a perceber as intenções das pessoas.",
    "You lived outside the law. Sneaky and quick-handed, and you start with a talent for alertness.": "Viveu à margem da lei. Furtivo e de mãos rápidas, e começa com um talento para estar alerta.",
    "You spent years studying. Learned in arcana and history, and you start with a little magic.": "Passou anos a estudar. Sabe de arcanismo e história, e começa com um pouco de magia.",
    "You trained for war. Athletic and intimidating, and you start skilled at fighting.": "Treinou para a guerra. Atlético e intimidante, e começa com perícia em combate.",
  },
  es: {
    "A fierce warrior who enters a Rage to hit harder and take less damage. Simple to play and very tough.":
      "Un guerrero feroz que entra en Furia para golpear más fuerte y recibir menos daño. Sencillo de jugar y muy resistente.",
    "A performer whose music is magic. Helps allies, hinders enemies, and is good at nearly every skill.":
      "Un artista cuya música es magia. Ayuda a sus aliados, entorpece a sus enemigos y es bueno en casi todas las habilidades.",
    "A servant of a god who channels divine power. The best healer, with strong support and protective spells.":
      "Un siervo de un dios que canaliza poder divino. El mejor sanador, con potentes conjuros de apoyo y protección.",
    "A guardian of nature who casts primal magic and can turn into animals. Flexible and great at control.":
      "Un guardián de la naturaleza que lanza magia primigenia y puede transformarse en animales. Flexible y genial para controlar.",
    "A trained expert with weapons and armor. Straightforward, durable and reliable: a great first class.":
      "Un experto entrenado en armas y armaduras. Directo, duro y fiable: una gran primera clase.",
    "A martial artist who fights with fists and focus. Very fast, hits many times, and avoids danger.":
      "Un artista marcial que lucha con los puños y la concentración. Muy rápido, golpea muchas veces y esquiva el peligro.",
    "A holy knight bound by an oath. Heavy armor, healing touch, and smites that add big bursts of damage.":
      "Un caballero sagrado ligado a un juramento. Armadura pesada, toque sanador y castigos que añaden grandes ráfagas de daño.",
    "A hunter and wilderness expert. Good with a bow or two weapons, with some nature magic for tracking and support.":
      "Un cazador experto en tierras salvajes. Bueno con arco o con dos armas, con algo de magia natural para rastrear y apoyar.",
    "A sneaky specialist. Deals big damage with Sneak Attack, slips away from danger, and is the best at skills.":
      "Un especialista sigiloso. Hace mucho daño con el Ataque furtivo, escapa del peligro y es el mejor en habilidades.",
    "A born spellcaster with magic in the blood. Fewer spells, but you can bend them with Metamagic.":
      "Un lanzador de conjuros nato con magia en la sangre. Menos conjuros, pero puedes moldearlos con Metamagia.",
    "A spellcaster who made a pact with a powerful being. Few spell slots that come back fast, and a strong magic blast.":
      "Un lanzador de conjuros que hizo un pacto con un ser poderoso. Pocos espacios de conjuro que se recuperan rápido, y una potente descarga mágica.",
    "A scholar of magic with the biggest spell list. Fragile, but can prepare the right spell for almost any problem.":
      "Un estudioso de la magia con la lista de conjuros más amplia. Frágil, pero puede preparar el conjuro adecuado para casi cualquier problema.",
    "Rage harder and attack more. The simplest, most aggressive Barbarian.": "Furia más intensa y más ataques. El Bárbaro más sencillo y agresivo.",
    "Learn spells from any class and cut enemies down with words. A Bard who knows a little of everything.":
      "Aprende conjuros de cualquier clase y derriba enemigos con palabras. Un Bardo que sabe un poco de todo.",
    "The healer's path: your healing spells restore much more. Ideal if you want to keep the party standing.":
      "El camino del sanador: tus conjuros de curación restauran mucho más. Ideal para mantener al grupo en pie.",
    "A spell-focused Druid drawing on a land you love. More spells and ways to recover your magic.":
      "Un Druida centrado en los conjuros, ligado a una tierra que ama. Más conjuros y formas de recuperar su magia.",
    "Hit critical blows more often and stay tough. The easiest Fighter to play.": "Asesta golpes críticos más a menudo y aguanta mucho. El Guerrero más fácil de jugar.",
    "Knock enemies prone, push them away, and stop them reacting with your strikes.": "Derriba a los enemigos, apártalos y evita que reaccionen con tus golpes.",
    "The classic shining knight: honest, protective, and backed by holy light.": "El clásico caballero resplandeciente: honesto, protector y respaldado por la luz sagrada.",
    "A Ranger who specialises in taking down dangerous foes, alone or in groups.": "Un Explorador especializado en abatir enemigos peligrosos, solos o en grupo.",
    "A nimble burglar who uses items quickly, climbs fast, and makes the most of every turn.": "Un ladrón ágil que usa objetos rápido, trepa deprisa y aprovecha cada turno.",
    "Your magic comes from a dragon. Tougher than other Sorcerers, with stronger elemental spells and eventually wings.":
      "Tu magia viene de un dragón. Más resistente que otros Hechiceros, con conjuros elementales más fuertes y, con el tiempo, alas.",
    "Your pact is with a demon or devil. Gain temporary hit points as foes fall, and fiery spells.":
      "Tu pacto es con un demonio o un diablo. Ganas puntos de golpe temporales cuando caen tus enemigos, y conjuros de fuego.",
    "A Wizard who specialises in destructive spells like Fireball, and can shape them to spare allies.":
      "Un Mago especializado en conjuros destructivos como Bola de fuego, que puede moldearlos para no dañar a sus aliados.",
    "Proud folk descended from dragons. You breathe a blast of elemental energy and shrug off that same element.":
      "Un pueblo orgulloso que desciende de dragones. Exhalas una ráfaga de energía elemental y resistes ese mismo elemento.",
    "Sturdy, stubborn folk shaped by stone. Very hard to kill, resistant to poison, and good at seeing in the dark.":
      "Un pueblo robusto y testarudo forjado por la piedra. Muy difícil de matar, resistente al veneno y con buena vista en la oscuridad.",
    "Graceful, long-lived folk touched by the Feywild. Keen senses, hard to charm, and you don't need to sleep.":
      "Un pueblo elegante y longevo tocado por el Feywild. Sentidos agudos, difícil de hechizar y no necesitas dormir.",
    "Small, curious and clever. Your quick mind resists magic that tries to affect it.": "Pequeño, curioso e ingenioso. Tu mente ágil resiste la magia que intenta afectarla.",
    "Towering folk with giant ancestors. Big, strong, and able to call on a giant's power for a short burst.":
      "Un pueblo altísimo con antepasados gigantes. Grande, fuerte y capaz de invocar por un momento el poder de un gigante.",
    "Small, cheerful and surprisingly lucky. You can reroll bad luck and slip past bigger creatures.":
      "Pequeño, alegre y sorprendentemente afortunado. Puedes repetir tiradas de mala suerte y escabullirte entre criaturas más grandes.",
    "Adaptable and ambitious, found everywhere. Humans are a good fit for any class.": "Adaptables y ambiciosos, están en todas partes. Los humanos encajan bien con cualquier clase.",
    "Tough, relentless folk. When you'd drop to 0 hit points you can stay standing, and you can surge forward in a fight.":
      "Un pueblo duro e implacable. Cuando caerías a 0 puntos de golpe puedes seguir en pie, y puedes lanzarte hacia delante en combate.",
    "Folk with a fiendish heritage they didn't choose. Some innate magic and resistance to one kind of harm.":
      "Un pueblo con una herencia infernal que no eligió. Algo de magia innata y resistencia a un tipo de daño.",
    "Part human, part elf, at home in both worlds. Charming, versatile, and good with people.": "Mitad humano, mitad elfo, a gusto en ambos mundos. Encantador, versátil y hábil con la gente.",
    "Part human, part orc, strong and fierce. Hard to put down, and your critical hits land extra hard.":
      "Mitad humano, mitad orco, fuerte y feroz. Difícil de tumbar, y tus golpes críticos pegan aún más fuerte.",
    "You served in a temple. Good at religion and at reading people's intentions.": "Serviste en un templo. Sabes de religión y de leer las intenciones de la gente.",
    "You lived outside the law. Sneaky and quick-handed, and you start with a talent for alertness.":
      "Viviste al margen de la ley. Sigiloso y de manos rápidas, y empiezas con talento para estar alerta.",
    "You spent years studying. Learned in arcana and history, and you start with a little magic.": "Pasaste años estudiando. Sabes de arcanos e historia, y empiezas con un poco de magia.",
    "You trained for war. Athletic and intimidating, and you start skilled at fighting.": "Te entrenaste para la guerra. Atlético e intimidante, y empiezas con destreza en el combate.",
  },
};
