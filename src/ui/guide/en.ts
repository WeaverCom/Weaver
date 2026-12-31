import type { GuideText } from "./types";

const en: GuideText = {
  folder: [
    {
      title: "What you'll need",
      body: [
        {
          p: "This connects your group through a folder in the cloud, like Google Drive. Your players' characters then appear in your campaign by themselves, and they get your rule changes without you sending anything.",
        },
        {
          ul: [
            "About **5 minutes**.",
            "**Google Drive**, **Dropbox** or **OneDrive**, with its app installed on this computer (the app that puts your cloud files in a normal folder).",
            "**Chrome** or **Edge**, or the Weaver desktop app. Firefox and Safari can't open folders: if anyone in your group uses them, go back and pick the other option.",
          ],
        },
        { tip: "Not sure if the app is installed? Look for a Google Drive, Dropbox or OneDrive folder in your computer's file explorer. If it's there, you're ready." },
      ],
    },
    {
      title: "Make a folder and share it",
      body: [
        { p: "Make one new, empty folder just for this campaign and share it with your players. Pick your service:" },
        {
          services: {
            gdrive: [
              "Go to **drive.google.com**.",
              "Click **New**, then **New folder**. Name it after your campaign and click **Create**.",
              "Right-click the folder and choose **Share**.",
              "Type each player's email. Next to their name, make sure it says **Editor**. Click **Send**.",
              "Tell your players: open **Shared with me**, right-click the folder and choose **Organize > Add shortcut**, then **My Drive**. Without this step the folder won't appear on their computer.",
            ],
            dropbox: [
              "Open the Dropbox folder on your computer (or **dropbox.com**).",
              "Make a new folder and name it after your campaign.",
              "Right-click the folder and choose **Share**.",
              "Type each player's email, choose **Can edit**, and click **Share**.",
              "Your players accept the email invitation. The folder then appears in their Dropbox.",
            ],
            onedrive: [
              "Open **onedrive.live.com** (or the OneDrive folder on your computer).",
              "Click **New > Folder** and name it after your campaign.",
              "Select the folder and click **Share**.",
              "Choose **Can edit**, type each player's email, and click **Send**.",
              "Tell your players: open **Shared**, select the folder and choose **Add shortcut to My files**. Without this step the folder won't appear on their computer.",
            ],
          },
        },
        { tip: "Wait a minute after creating the folder so it reaches your computer. You'll find it in your computer's Google Drive, Dropbox or OneDrive folder." },
      ],
    },
    {
      title: "Choose the folder here",
      body: [
        { p: "Click the button and find the folder you just made, inside your Google Drive, Dropbox or OneDrive folder. Select it and confirm." },
        { action: "choose-folder" },
        { p: "Your browser then asks if Weaver may **view and edit files** in that folder. Click **Allow** (sometimes twice). Weaver only touches that one folder." },
        { tip: "Weaver keeps everything it puts in the folder scrambled, so it can't be read by opening the files. Only people with your campaign file can read it." },
      ],
    },
    {
      title: "Send the campaign file to your players",
      body: [
        { p: "Your players need one small file from you. It tells their Weaver about your campaign and how to reach the folder." },
        { action: "share-file" },
        { p: "Send that file to each player any way you like: chat, email, a USB stick. Then each player:" },
        {
          ol: [
            "Opens Weaver in Chrome or Edge.",
            "Goes to **Campaigns** and clicks **Join with a file…**, then picks your file.",
            "Clicks **Choose the folder…** and selects the shared folder on their computer.",
            "Clicks **New character in this campaign**. That's it.",
          ],
        },
        { tip: "Your session notes never go in this file or in the folder. They stay on your computer." },
      ],
    },
    {
      title: "All done",
      body: [
        { p: "Your party is connected. When a player builds or levels up a character, it appears in your **Party** tab within a few minutes. To see it right away, click **Sync now**." },
        { p: "If something looks wrong, open **Help** in the menu: it lists every message Weaver can show and what to do." },
      ],
    },
  ],
  firebase: [
    {
      title: "What you'll need",
      body: [
        {
          p: "Firebase is a free service from Google that stores small amounts of data online. You'll make your own space there (called a **project**) for this campaign.",
        },
        { p: "Your players don't need to do anything except open the file you send them, in any browser." },
        { ul: ["About **10 to 15 minutes**, once.", "A **Google account** (the one you use for Gmail works).", "No payment: the free plan is far more than one group needs. Don't add a card."] },
        { tip: "Keep this window open. You'll go back and forth between Weaver and the Firebase website. Each step below says exactly what to click." },
      ],
    },
    {
      title: "Create your Firebase project",
      body: [
        { action: "open-firebase" },
        {
          ol: [
            "Sign in with your Google account if asked.",
            "Click **Create a project** (it may say **Add project** or **Get started**).",
            "Type a name, for example **tuesday-group**, accept the terms and click **Continue**.",
            "When it asks about **Google Analytics**, switch it **off**. Click **Create project**.",
            "Wait until it says your project is ready, then click **Continue**.",
          ],
        },
        { tip: "If Firebase asks you to pick a plan, keep the free one (called **Spark**)." },
      ],
    },
    {
      title: "Let players sign in without accounts",
      body: [
        { p: "This lets each player's Weaver connect by itself, with no usernames or passwords." },
        {
          ol: [
            "In the menu on the left of the Firebase website, click **Build**, then **Authentication**. (If you don't see the menu, click the small **☰** icon.)",
            "Click **Get started**.",
            "Open the **Sign-in method** tab.",
            "In the list, click **Anonymous**.",
            "Switch it to **Enable** and click **Save**.",
          ],
        },
      ],
    },
    {
      title: "Create the database",
      body: [
        { p: "This is where the campaign and the characters will be kept." },
        {
          ol: [
            "In the left menu, click **Build**, then **Firestore Database**.",
            "Click **Create database**.",
            "Pick any location near you and click **Next**.",
            "Choose **Start in production mode** and click **Create** (or **Enable**). Wait a moment.",
          ],
        },
        { tip: '"Production mode" sounds scary but it\'s the safe choice: nobody can read anything until the next step lets your group in.' },
      ],
    },
    {
      title: "Paste Weaver's protection rules",
      body: [
        { p: "These rules decide who may see and change things: only players you approve can see the campaign, and each player can only change their own character." },
        { action: "copy-rules" },
        {
          ol: [
            "In Firebase, still in **Firestore Database**, open the **Rules** tab.",
            "Click inside the big text box, select everything (**Ctrl+A**, or **Cmd+A** on a Mac) and delete it.",
            "Paste the rules you just copied (**Ctrl+V**, or **Cmd+V**).",
            "Click **Publish**.",
          ],
        },
      ],
    },
    {
      title: "Copy the project settings into Weaver",
      body: [
        { p: "Last step: tell Weaver where your project is." },
        {
          ol: [
            "In Firebase, click the **gear icon ⚙** at the top of the left menu, then **Project settings**.",
            "Scroll down to **Your apps** and click the round **</>** icon (Web).",
            "Type any nickname, for example **weaver**. Leave the other box unticked. Click **Register app**.",
            "Firebase shows some code that starts with **const firebaseConfig = {**. Select all of that code and copy it.",
            "Paste it in the box below and click **Connect**.",
          ],
        },
        { action: "paste-config" },
        { tip: "This code isn't a password: it only says where your project is. The rules from the previous step are what protect it." },
      ],
    },
    {
      title: "Invite your players",
      body: [
        { p: "Your players join with a link. Show them its code to scan with their phone's camera, or send it." },
        { action: "invite" },
        { p: "Then each player:" },
        {
          ol: [
            "Opens the link, in any browser.",
            "Types their name and clicks **Ask to join**.",
            "Waits for you. On your campaign page, a yellow box **Devices asking to join** shows their name: click **Approve**.",
            "After that, they click **New character in this campaign**.",
          ],
        },
        { tip: "Only approve names you recognise. If someone else got the link, click **Decline** and they can't see anything." },
      ],
    },
    {
      title: "All done",
      body: [
        { p: "Your party is connected. When a player builds or levels up a character, it appears in your **Party** tab within a few minutes. To see it right away, click **Sync now**." },
        { p: "If something looks wrong, open **Help** in the menu: it lists every message Weaver can show and what to do." },
      ],
    },
  ],
  /** Reuses the campaign Firebase steps that apply as they are (project, database, settings). */
  get personal() {
    const f = this.firebase;
    return [
      {
        title: "What you'll need",
        body: [
          {
            p: "Firebase is a free service from Google that stores small amounts of data online. You'll make your own space there (called a **project**).",
          },
          { p: "Weaver keeps your characters and campaigns there, encrypted, and every device you connect stays in step." },
          { ul: ["About **10 minutes**, once.", "A **Google account** (the one you use for Gmail works).", "No payment: the free plan is far more than one person needs. Don't add a card."] },
          {
            warn: "Do this on **one device only**. Your other devices join at the end with a **transfer code**. Setting up again on another device makes a separate, empty space that doesn't sync with this one.",
          },
          { tip: "Already use Firebase for a campaign you run? Use that same project: skip to the rules step and publish the new rules." },
        ],
      },
      f[1],
      {
        title: "Let Weaver sign in without an account",
        body: [
          { p: "This lets Weaver connect by itself, with no username or password." },
          {
            ol: [
              "In the menu on the left of the Firebase website, click **Build**, then **Authentication**. (If you don't see the menu, click the small **☰** icon.)",
              "Click **Get started**.",
              "Open the **Sign-in method** tab.",
              "In the list, click **Anonymous**.",
              "Switch it to **Enable** and click **Save**.",
            ],
          },
        ],
      },
      f[3],
      {
        title: "Paste Weaver's protection rules",
        body: [
          { p: "These rules make sure only you can see and change your data." },
          { action: "copy-rules" as const },
          { tip: "Reusing your campaign's project? Do this step anyway: the rules now have a part for your own devices, and without it Firebase refuses access." },
          {
            ol: [
              "In Firebase, still in **Firestore Database**, open the **Rules** tab.",
              "Click inside the big text box, select everything (**Ctrl+A**, or **Cmd+A** on a Mac) and delete it.",
              "Paste the rules you just copied (**Ctrl+V**, or **Cmd+V**).",
              "Click **Publish**.",
            ],
          },
        ],
      },
      f[5],
      {
        title: "Add your other devices",
        body: [
          { p: "This device is connected. On each of your other devices:" },
          {
            ol: [
              "Here, in **Settings**, click **Show my transfer code**, then **Copy**. Send it to yourself (for example by email or a notes app).",
              "On the other device, open Weaver and go to **Settings**, **Sync between devices**.",
              "Paste the code in **Paste a code from your other device** and click **Use this code**.",
            ],
          },
          { warn: "Anyone with that code can read your synced data and act as you. Only send it to yourself." },
          { p: "Changes reach your other devices within about half a minute while Weaver is open." },
        ],
      },
    ];
  },
  help: [
    {
      id: "start",
      title: "Getting started",
      body: [
        { p: "Weaver makes characters for 5th Edition fantasy games and helps you play them. Everything is saved in this browser, on this computer." },
        {
          ol: [
            "Open **Characters** and click **New character**.",
            "Follow the steps. Each one explains your choices, and **Next** takes you on.",
            "When every step is done, **Play** unlocks: hit points, spells and rests.",
          ],
        },
        { warn: "Clearing your browser's data deletes your characters. Now and then, open **All characters** and choose **⋯ > Export all** to save a backup." },
        { fold: "Print your sheet", body: [{ p: "Open the **Sheet** tab, then **⋯ > Print the sheet**." }] },
        {
          fold: "Show your character to friends",
          body: [{ p: "**⋯ > Share a picture** makes a picture for a post or a story. You decide where to send it." }, { p: "Its **Tapestry** is another: a band sewn for each session you play." }],
        },
      ],
    },
    {
      id: "campaigns",
      title: "Campaigns",
      body: [
        { p: "A campaign is your group's game. The Game Master (GM) makes it; players join it." },
        { h: "You're the GM" },
        { ol: ["Click **Campaigns > New campaign**.", "In **Rules**, choose the books allowed, the starting level and any house rules.", "Bring in your players: the next topic shows how."] },
        { h: "You're a player" },
        { ol: ["Open the link your GM sent, or choose **Campaigns > Join with a file…**.", "Click **New character in this campaign**. You only see what your GM allowed."] },
        { fold: "Play without connecting", body: [{ ol: ["The player sends the GM their character file: **⋯ > Export to a file**.", "The GM adds it in **Party**, with **Add character files…**."] }] },
        {
          fold: "Start from an adventure",
          body: [
            { p: "**New campaign** also offers **The Drowned Bell**, a short adventure that comes with Weaver. If you were given another, choose **An adventure from a file…**." },
            { p: "**Find campaigns online…** lists what other GMs shared. Weaver also offers to add the packs a campaign needs." },
            { p: "Everything is prepared. **Sessions > Scenes** has words to read out, who's there and the fight at hand." },
          ],
        },
        {
          fold: "Make an adventure of your campaign",
          body: [
            { p: "Open the campaign's **⋯** menu and choose **Make an adventure of it**. Others can then play it too." },
            { p: "Choose if only the world goes along, or its heroes too. Weaver asks each player about their own hero first." },
            { p: "Save it as a file, or choose **Share online…** to offer it to every GM." },
          ],
        },
      ],
    },
    {
      id: "connect",
      title: "Connecting your party",
      body: [
        { p: "There are two ways, and only the GM sets them up." },
        { h: "In the same room" },
        {
          ol: [
            "On the campaign's first page, the GM clicks **Open tonight's table**.",
            "Each player scans the code on that screen with their phone's camera.",
            "The GM scans the code each player gets.",
          ],
        },
        { p: "From then on every screen follows the game: rolls, hit points, turns and maps." },
        {
          fold: "What you need for it",
          body: [
            {
              ul: [
                "Everyone on the same Wi-Fi. A phone's hotspot works too.",
                "No internet: nothing goes over it. The table ends when you close it.",
                "The website, if you use Linux: the desktop app there can't do this yet.",
              ],
            },
          ],
        },
        { h: "From anywhere" },
        { p: "Characters and rule changes travel by themselves, with no files to swap. Open your campaign, pick one of these under **Connect the party**, and a guide opens." },
        {
          table: {
            head: ["", "Shared folder", "Firebase"],
            rows: [
              ["Best when", "Everyone uses Chrome or Edge, and you have Google Drive, Dropbox or OneDrive", "Someone uses Firefox, Safari or a phone, or you want it easy for players"],
              ["Setup time", "About 5 minutes", "About 10 to 15 minutes"],
              ["What players do", "Open your file, pick the shared folder once", "Open your file, type their name, wait for your approval"],
              ["Cost", "Free", "Free"],
            ],
          },
        },
        {
          fold: "See the deals your players make",
          body: [
            { p: "Once connected, you hear what they bought, sold or gave each other, and the usual price when they paid less." },
            { p: "**Overview > Deals and changes** keeps the list, with coins and items changed by hand." },
          ],
        },
      ],
    },
    {
      id: "calendar",
      title: "Agreeing on a date",
      body: [
        { p: "A campaign's **Calendar** shows booked sessions and helps you find a date. Everyone sees it in their own time zone." },
        { h: "The GM asks" },
        {
          ol: [
            "Click **Ask when everyone can play**.",
            "Choose the dates, the hours and how long you'll play.",
            "Mark your own times. Sessions already booked show beside the hours.",
            "Click **Ask the players**.",
          ],
        },
        { h: "Everyone answers" },
        {
          ul: [
            "Mark the hours you're free or busy, or pick **Suggest** and click the hour to start at.",
            "Give each suggested date a thumbs up or down. While you're busy then, your thumbs up counts as down.",
          ],
        },
        { h: "The GM schedules" },
        { p: "Click **Schedule** beside a date. It shows on everyone's calendar." },
        { fold: "Why a date is invalid", body: [{ p: "Someone gave it a thumbs down, or is busy at that time. It stays in the list, with the reason." }] },
        {
          fold: "Put a session in your own calendar",
          body: [
            { p: "Pick its day and click **Add to your calendar**: **Google Calendar**, or a **Calendar file (.ics)** for Apple Calendar, Outlook and others." },
            { p: "It's a copy, so add it again if the session moves." },
          ],
        },
      ],
    },
    {
      id: "world",
      title: "Your world (for GMs)",
      body: [
        { p: "In a campaign's **World** tab you write down the people, places and notes of your story, and decide what your players see." },
        {
          ol: [
            "The first time, click **Start with suggested types**.",
            "Click **+ New entry…**, pick a kind and fill in its fields.",
            "Every entry starts **hidden**. Click the **eye** next to its name to reveal it to everyone.",
          ],
        },
        {
          fold: "Reveal only a part, or only to some",
          body: [
            {
              ul: [
                "Each field has its own eye: reveal an NPC's name but keep their **Secrets** hidden.",
                "Click the label next to the eye to reveal to **some characters** only.",
                "Or pick **When…**: at a **story milestone** you tick off, a session number, or a character's level or role.",
                "**See as** shows exactly what one character's player sees.",
                "**Hide all** keeps the whole world and every handout from players while you prepare.",
              ],
            },
          ],
        },
        {
          fold: "Character roles",
          body: [
            { p: "Roles are things like hometown or faction, in the **Rules** tab. Players pick theirs, or you set them." },
            { p: "You can then reveal entries only to, say, members of a cult." },
          ],
        },
        {
          fold: "Your own kinds of entries",
          body: [{ p: "The button after the kinds makes new ones, and you can rename those you have. A kind can be a sort of another: Districts are a sort of Places." }],
        },
        {
          fold: "Put entries together",
          body: [
            {
              ul: [
                "The **+** next to an entry makes one inside it, like a tavern in a city. You can also drag one onto another.",
                '**Relations** link them: "works for", "ally of".',
                "The **Relations** view draws the whole web. Double-click an entry there, then click another, to relate them.",
              ],
            },
          ],
        },
        {
          fold: "Maps",
          body: [
            {
              ul: [
                "Give an entry a picture and open it in **Maps**. The full-screen button fills the window.",
                "The tools down the left drop pins, draw regions and routes, write text, paint fog of war and measure.",
                "**Settings** in the side panel has the scale, a battle grid, levels (floors) and the map the fight is on.",
                "Every pin, region, route and text can be hidden on its own.",
                "**Show players** opens the map on their devices.",
              ],
            },
          ],
        },
        { fold: "Prepare a fight", body: [{ p: "In **Combat**, **New fight** sets one up ahead of time. The play button loads it when it begins; until then, players see nothing of it." }] },
        {
          fold: "Fight on a map",
          body: [
            {
              ul: [
                "**Battle map** in **Combat** opens the fight on a map of your world, or on an empty grid.",
                "Players open it from **Play**. In their turn they drag their token, tap whoever they hit, lay down a spell's **Area** and send the damage.",
                "It counts once you click **Accept**. Tap a name first for half or none.",
                "**Settings** in the map's side panel sets when players may move.",
              ],
            },
          ],
        },
        {
          fold: "Sounds and music",
          body: [
            {
              ul: [
                "In **Sound**, pick a scene (a tavern, a storm at sea) and press **Play scene**.",
                "Set how much there is of each sound, and how loud it is.",
                "Add sounds and music, also **from your device**.",
                "It plays on your device only, and goes on while you use the rest of Weaver. The note button changes the scene or stops it.",
              ],
            },
          ],
        },
      ],
    },
    {
      id: "solo",
      title: "Playing without a GM",
      body: [
        { p: "Weaver can answer for the world while you play the heroes, alone or together." },
        {
          ol: [
            "In **Campaigns**, choose **Play without a GM**. Start empty, or from an adventure.",
            "**Make a hero**, or bring one you have.",
            "**Draw a scene** and play it: say what your heroes do, and roll on their sheets.",
          ],
        },
        { warn: "The scenes of a ready adventure keep notes for a GM. Open **What's in it** only once you've been there." },
        { fold: "When only a GM could know", body: [{ p: "**Ask the oracle** a yes or no question, and say how likely a yes is. Sometimes a twist comes with the answer." }] },
        { fold: "When you're stuck", body: [{ p: "Draw **An idea**, **Someone** to meet, **A twist**, or **A fight** your party can take." }] },
        { fold: "The villain", body: [{ p: "**A villain** has a plan nobody can read. It moves on by itself as scenes take time. Whenever you spoil it, click **We got in the way**." }] },
        { fold: "Fights", body: [{ p: "Click **Roll its turn** on a foe: it picks a target, walks there on the battle map and rolls. Nothing counts until you accept it." }] },
        { fold: "End a session", body: [{ p: "**End the session** writes what happened into **Sessions** and gives you an empty page." }] },
        { fold: "Use your own tables", body: [{ p: "Random tables named as scenes, people, twists or ideas are used instead of Weaver's. They can be yours, or from a pack." }] },
        { fold: "Play a campaign you already have this way", body: [{ p: "Tick **Played without a GM** in its **Rules**." }] },
      ],
    },
    {
      id: "vow",
      title: "Another game: Vow and Thread",
      body: [
        { p: "**Vow and Thread** is a small game about promises, made to play alone or without a GM. Your hero swears a vow, ties a red thread round their wrist, and sets out." },
        { h: "The quickest start" },
        { p: "In **Campaigns**, choose **Play without a GM**, then **The Silent Well**. Two heroes are ready." },
        { h: "Your own hero" },
        { p: "Click **New character**, then **Vow and Thread**. Write a line about who they are, and pick five numbers and three talents." },
        { fold: "Vows", body: [{ p: "Under **Vows**, click **New** and promise something. Whenever you overcome what stands in the way, **A step closer** marks it." }] },
        {
          fold: "When it's risky",
          body: [{ p: "Pick the move that fits. Your die and a number have to beat two other dice, one by one:" }, { ul: ["Both: a strong hit.", "One: it costs you something.", "None: trouble."] }],
        },
        { fold: "Momentum", body: [{ p: "**Momentum** is your luck so far. When it would beat the dice that you didn't, you can spend all of it." }] },
        { fold: "Your heroes' sheets", body: [{ p: "**Your heroes**, on a story's page, opens each hero's sheet, and brings you back." }] },
      ],
    },
    {
      id: "rules",
      title: "Your own rules (Workshop)",
      body: [
        { p: "In the **Workshop**, **New ruleset** makes rules your characters can use. They're then offered when you press **New character**." },
        { h: "Change a ruleset" },
        {
          ul: [
            "Pick the one it builds on: 5th Edition, or one of yours. All of its packs keep working.",
            "Add your own subclasses, spells and items on top.",
            "Choose where ability increases come from.",
          ],
        },
        { h: "Your own game system" },
        {
          ol: [
            "Start from a shape: a d20, 2d6, percentile, dice pools, story first, blank and more.",
            "In **Start**, click ready-made pieces to add them: health, magic, classes, a danger clock, a ship…",
            "Change any part in the other tabs. **Try it** shows the finished sheet as you go.",
          ],
        },
        { p: "Anyone can write packs for your system, as expansions." },
        {
          fold: "Formulas",
          body: [
            {
              ul: [
                "They make numbers depend on each other: 10 + @agility.",
                "**Insert…** lists everything they can use, and the result shows below.",
                "Rolls can spend and change tracks, and options can have prices and requirements.",
              ],
            },
          ],
        },
        {
          fold: "Saving and undoing",
          body: [{ p: "Everything you type saves by itself after a moment. An entry with errors waits until they're fixed." }, { p: "**Undo changes** brings back how it was when you opened it." }],
        },
        { fold: "Share your pack", body: [{ p: "Under **Check and export**, choose **Share online…**. Someone from Weaver looks at it, then everyone can find it in **Packs**." }] },
        {
          fold: "Help from the assistant",
          body: [{ p: "The **Assistant** button designs packs, rulesets and entries with you. Nothing changes until you apply it, and it can only change your own Workshop packs." }],
        },
      ],
    },
    {
      id: "devices",
      title: "Using Weaver on another computer or phone",
      body: [
        { p: "Your characters live on one device. There are three ways to have them on your others." },
        { h: "Firebase (recommended)" },
        { p: "Works in any browser and on phones." },
        {
          ol: [
            "On **one** device, set it up in **Settings > Sync between devices**.",
            "On each other device, open the same page and paste the first one's **transfer code**. Don't run the setup again there, or it gets its own empty space.",
          ],
        },
        { h: "Sync folder" },
        {
          ol: [
            "In **Settings > Sync between devices**, pick a folder that Google Drive, Dropbox or OneDrive keeps up to date.",
            "Pick the same folder on your other devices. Your characters and campaigns follow you.",
          ],
        },
        { p: "This folder is just for you: never share it." },
        { h: "By hand" },
        { ol: ["**Export all** on the old device, **Import file** on the new one.", "For connected campaigns, also copy your **transfer code**, in **Settings > Sync between devices**."] },
        { warn: "The transfer code lets a device act as you in your campaigns. Only paste it on your own devices. Never send it to anyone, not even your GM." },
        { fold: "Is the Firebase code secret?", body: [{ p: "No. The code you paste during the setup isn't secret; the transfer code is." }] },
      ],
    },
    {
      id: "problems",
      title: "If something goes wrong",
      body: [
        { p: "Find the message Weaver shows you:" },
        {
          table: {
            head: ["Message", "What to do"],
            rows: [
              ['"Anonymous sign-in is off…"', "In Firebase: **Build > Authentication > Sign-in method > Anonymous > Enable > Save**."],
              ['"No Firestore database…"', "In Firebase: **Build > Firestore Database > Create database**."],
              ["\"…can't be read with this device's key\"", "This device was set up on its own. Copy the transfer code from a device that already syncs and paste it here (Settings)."],
              ['"Firebase refused access…"', "The protection rules are missing. Open the setup guide again and redo the **rules** step."],
              [
                '"This Firebase is already connected"',
                "Someone set this project up before you. If it was you on another device, cancel and paste that device's transfer code here (Settings). If it was someone else, ask them first.",
              ],
              ['"…belongs to another device"', "You're on a different computer from the one that connected the campaign. Copy your transfer code from that computer (Settings)."],
              ['"…used up today\'s free quota"', "Rare. Wait until tomorrow; it carries on by itself."],
              ['"This browser can\'t use folders"', "Use Chrome or Edge, the desktop app, or connect with Firebase instead."],
              ["A **Reconnect** button", "The browser forgot its permission after a restart. Click it and allow."],
              ['"Choose the folder…" (player)', "Pick the shared folder. Can't find it? On Google Drive or OneDrive, add a shortcut to it first (see the setup guide)."],
              ['"Waiting for your GM to approve…" (player)', "Your GM needs to click **Approve** on their campaign page."],
              ['"…was changed from another device" (GM)', "If that player got a new device or cleared their browser, click **Accept this change**. Otherwise ignore it: your copy stays."],
              ['"…was first sent from another device" (player)', "Ask your GM to click the **unlock** icon on your character's row in **Party**, or copy your transfer code from your old device."],
              ['"The rules … weren\'t from your GM" (player)', "Someone else changed the campaign. Weaver ignored it. Tell your GM."],
            ],
          },
        },
      ],
    },
    {
      id: "privacy",
      title: "Privacy",
      body: [
        {
          ul: [
            "Weaver has no server and collects nothing. Your data stays on your devices.",
            "If you connect or sync, it also goes to the folder or Firebase project you choose. That storage is yours, under the terms of the company that runs it.",
            "What Weaver puts there is scrambled: someone browsing the folder or Firebase can't read it.",
            "Each piece is stamped by the person who wrote it, so nobody can pretend to be the GM or overwrite someone else's character.",
            "Your session notes, your books and your settings are never sent to your group.",
          ],
        },
      ],
    },
  ],
};

export default en;
