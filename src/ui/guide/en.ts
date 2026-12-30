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
          p: "Firebase is a free service from Google that stores small amounts of data online. You'll make your own space there (called a **project**) for this campaign. Your players don't need to do anything except open the file you send them, in any browser.",
        },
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
            p: "Firebase is a free service from Google that stores small amounts of data online. You'll make your own space there (called a **project**). Weaver keeps your characters and campaigns there, encrypted, and every device you connect stays in step.",
          },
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
        { p: "Weaver helps you make characters for 5th Edition fantasy games and play them. Everything is saved in this browser, on this computer." },
        {
          ol: [
            "Open **Characters** in the menu and click **New character**. **All characters** shows everyone you've made.",
            "Follow the numbered steps. Each one explains your choices. Click **Next** when you're done with a step.",
            "When every step is done, the **Play** tab unlocks: it tracks hit points, spells and rests during a game.",
            "To print your sheet, open the **Sheet** tab, then **⋯ > Print the sheet**.",
            "To show your character to friends, choose **⋯ > Share a picture**. It makes a picture for a post or a story; you decide where to send it. Its **Tapestry** is another: a band sewn for each session you play.",
          ],
        },
        {
          warn: "Clearing your browser's data deletes your characters. Now and then, open **All characters** and choose **⋯ > Export all** to save a backup file. Weaver reminds you from time to time.",
        },
      ],
    },
    {
      id: "campaigns",
      title: "Campaigns",
      body: [
        { p: "A campaign is your group's game. The Game Master (GM) makes it; players join it." },
        {
          table: {
            head: ["If you are…", "Do this"],
            rows: [
              ["The GM", "**Campaigns > New campaign**. In **Rules**, choose which books are allowed, the starting level and any house rules. Then connect your party (below) or send files by hand."],
              ["A player", "The link your GM sent, or **Campaigns > Join with a file…**. Then **New character in this campaign**: you'll only see what your GM allowed."],
            ],
          },
        },
        { p: "Without a connection, players send their character file to the GM (**⋯ > Export to a file**) and the GM adds it with **Add character files…** in the **Party** tab." },
        {
          p: "**Starting from an adventure.** **New campaign** also offers **The Drowned Bell**, a short adventure that comes with Weaver, and any adventure file you're given (**An adventure from a file…**). Everything is prepared: **Sessions > Scenes** walks you through it, with words to read out, who's there and the fight at hand. To share a campaign of yours the same way, open its **⋯** menu and choose **Make an adventure of it**.",
        },
      ],
    },
    {
      id: "connect",
      title: "Connecting your party",
      body: [
        {
          p: "**Playing in the same room?** Click **Open tonight's table** on your campaign's first page. Each player scans the code on your screen with their phone's camera, and you scan the one they get. From then on every screen follows the game: rolls, hit points, turns and maps. Everyone has to be on the same Wi-Fi (a phone's hotspot works too), nothing goes over the internet, and it ends when you close it. The desktop app for Linux can't do this yet: use the website there.",
        },
        {
          p: "Connecting means characters and rule changes travel by themselves, with no files to swap. Only the GM sets it up: open your campaign and click one of the two options in the yellow **Connect the party** box. A step-by-step guide opens.",
        },
        {
          table: {
            head: ["", "Shared folder", "Firebase"],
            rows: [
              ["Best when", "Everyone uses Chrome or Edge and you use Google Drive, Dropbox or OneDrive", "Someone uses Firefox, Safari or a phone, or you want players to do nothing"],
              ["Setup time", "About 5 minutes", "About 10 to 15 minutes"],
              ["What players do", "Open your file, pick the shared folder once", "Open your file, type their name, wait for your approval"],
              ["Cost", "Free", "Free"],
            ],
          },
        },
        {
          p: "Once connected, you hear of every deal your players make: what they bought, sold or gave each other, and the usual price when they paid less. **Overview > Deals and changes** keeps the list, with coins and items changed by hand.",
        },
      ],
    },
    {
      id: "calendar",
      title: "Agreeing on a date",
      body: [
        { p: "A campaign's **Calendar** shows booked sessions and helps your group find a date. Everyone reads the times in their own time zone." },
        {
          ol: [
            "**The GM asks.** Click **Ask when everyone can play**, choose the dates (for example **Next week**), the hours and how long you'll play, and mark your own times. Sessions already booked, in this campaign and your others, show beside the hours. Then click **Ask the players**.",
            "**Everyone answers.** Mark the hours you're free or busy, or pick **Suggest** and click the hour to start at. Give each suggested date a thumbs up or down.",
            "**The GM schedules.** Click **Schedule** beside a date. It shows on everyone's calendar.",
          ],
        },
        { tip: "One thumbs down, or anyone busy at that time, makes a suggested date **Invalid**. It stays in the list, with the reason." },
        {
          p: "To keep a session in your own calendar, pick its day and click **Add to your calendar**: **Google Calendar**, or a **Calendar file (.ics)** for Apple Calendar, Outlook and others. It's a copy, so add it again if the session moves.",
        },
      ],
    },
    {
      id: "world",
      title: "Your world (for GMs)",
      body: [
        { p: "In a campaign's **World** tab you write down the people, places, factions, maps and notes of your story, and decide what your players see." },
        {
          ol: [
            "Click **Start with suggested types** the first time. You can rename them or make your own with the button after the kinds; a kind can be a sort of another (Districts are a sort of Places).",
            "Click **+ New entry…**, pick a kind, and fill in its fields. Add or remove fields freely.",
            "Every entry starts **hidden**. Click the **eye** next to its name to reveal it to everyone.",
            "Each field has its own eye too: reveal an NPC's name and job but keep their **Secrets** hidden.",
            "For more control, click the label next to the eye: reveal to **some characters** only, or **When…** something happens: a **story milestone** you tick off, a session number, a character's level or role.",
            'Put entries inside others (a tavern in a city in a region): the **+** next to an entry in the list makes one inside it, or drag an entry onto another, and link them under **Relations** ("works for", "ally of"). The **Relations** view draws the whole web; double-click an entry there, then click another, to relate them.',
            "Give an entry a picture and open it in **Maps** (the full-screen button fills the window). The tools down the left drop pins, draw regions and routes, write text, paint fog of war and measure; **Settings** in the side panel sets the scale, a battle grid, levels (floors) and the map the fight is on. Every pin, region, route and text can be hidden on its own, and **Show players** opens the map on their devices.",
            "Use **See as** to check exactly what one character's player sees.",
            "**Hide all** keeps the whole world and every handout from players while you prepare.",
          ],
        },
        { tip: "**Character roles** (in the **Rules** tab) are things like hometown or faction. Players pick theirs, or you set them, and you can reveal entries only to, say, members of a cult." },
        { tip: "In **Combat**, **New fight** sets up a fight ahead of time; the play button loads it into the tracker when it begins. Players see nothing of it until you start the fight." },
        {
          tip: "**Battle map** in **Combat** opens the fight on a map of your world, or on an empty grid made on the spot. Players open it from **Play**: in their turn they drag their own token, tap whoever they hit, lay down a spell's **Area** and send the damage. It counts once you click **Accept**; tap a name first for half or none. **Settings** in the map's side panel sets when players may move.",
        },
        {
          tip: "In **Sound**, pick a scene (a tavern, a storm at sea) and press **Play scene**. Set how much there is of each sound, from a few tavern guests to a packed room, and how loud it is; add sounds and music, also **from your device**. It plays on your device only, and goes on while you use the rest of Weaver: the note button changes the scene or stops it.",
        },
      ],
    },
    {
      id: "solo",
      title: "Playing without a GM",
      body: [
        { p: "No GM, or nobody to play with? Weaver can answer for the world while you play the heroes, alone or together." },
        {
          ol: [
            "In **Campaigns**, choose **Play without a GM**, or tick **Played without a GM** in a campaign's **Rules**. Start empty, or from an adventure.",
            "**Make a hero**, or bring one you have. Then **Draw a scene** and play it: say what your heroes do, and roll on their sheets.",
            "When only a GM could know something, **Ask the oracle** a yes or no question, and say how likely a yes is. Sometimes a twist comes with the answer.",
            "Stuck? Draw **An idea**, **Someone** to meet, **A twist**, or **A fight** your party can take.",
            "**A villain** has a plan nobody can read. It moves on by itself as scenes take time. Whenever you spoil it, click **We got in the way**.",
            "In a fight, click **Roll its turn** on a foe: it picks a target, walks there on the battle map and rolls. Nothing counts until you accept it.",
          ],
        },
        {
          tip: "**End the session** writes what happened into **Sessions** and gives you an empty page. Random tables of your own, or from a pack, named as scenes, people, twists or ideas are used instead of Weaver's.",
        },
        { warn: "The scenes of a ready adventure keep notes for a GM. Open **What's in it** only once you've been there." },
      ],
    },
    {
      id: "vow",
      title: "Another game: Vow and Thread",
      body: [
        { p: "Weaver also comes with **Vow and Thread**, a small game about promises, made to play alone or without a GM. Your hero swears a vow, ties a red thread round their wrist, and sets out." },
        {
          ol: [
            "The quickest start: in **Campaigns**, **Play without a GM**, then **The Silent Well**. Two heroes are ready.",
            "Or make your own: **New character**, **Vow and Thread**. A line about who they are, five numbers and three talents.",
            "Under **Vows**, click **New** and promise something. Whenever you overcome what stands in the way, **A step closer** marks it.",
            "Is it risky? Pick the move that fits. Your die and a number have to beat two other dice, one by one: both is a strong hit, one costs you something, none is trouble.",
            "**Momentum** is your luck so far. When it would beat the dice that you didn't, you can spend all of it.",
          ],
        },
        { tip: "**Your heroes**, on a story's page, opens each hero's sheet, and brings you back." },
      ],
    },
    {
      id: "rules",
      title: "Your own rules (Workshop)",
      body: [
        { p: "In the **Workshop**, **New ruleset** makes rules your characters can use." },
        {
          ol: [
            "**Change a ruleset**: pick the one it builds on (5th Edition, or one of yours). All of its packs keep working; add your own subclasses, spells and items on top, and choose where ability increases come from.",
            "**Your own game system**: start from a shape (a d20, 2d6, percentile, dice pools, bigger dice, old-school, story first, or blank). In **Start**, click ready-made pieces to add them: health, magic, classes, levels, stress, a danger clock, a ship… The other tabs change every part of it, and **Try it** shows the finished sheet as you go.",
            "It is then one of the rules offered when you press **New character**. Packs made for it are expansions anyone can write.",
          ],
        },
        {
          tip: "Formulas are how numbers depend on each other: 10 + @agility. **Insert…** lists everything they can use, and the result shows below. Rolls can spend and change tracks, and options can have prices and requirements.",
        },
        { tip: "Everything you type in the Workshop saves by itself after a moment. An entry with errors waits until they're fixed; **Undo changes** brings back how it was when you opened it." },
        {
          tip: "The **Assistant** button in the Workshop can design packs, rulesets and entries with you. It proposes each change on a card; nothing changes until you apply it, and it can only change your own Workshop packs.",
        },
      ],
    },
    {
      id: "devices",
      title: "Using Weaver on another computer or phone",
      body: [
        { p: "Your characters live on one device. To have them on your others:" },
        {
          ul: [
            "**Firebase** (recommended; Settings > Sync between devices): works in any browser and on phones. Set it up on **one** device. On each other device, paste that device's **transfer code** (Settings): don't run the setup again there, or it gets its own empty space. The Firebase code you paste during setup isn't secret; the transfer code is.",
            "**Sync folder** (Settings > Sync between devices): pick a folder that Google Drive, Dropbox or OneDrive keeps up to date. Your characters, campaigns and your campaign access follow you to every device that uses the same folder. This folder is just for you: never share it.",
            "**By hand**: **Export all** on the old device, **Import file** on the new one. For connected campaigns, also copy your **transfer code**: Settings > Using your campaigns on another device.",
          ],
        },
        { warn: "The transfer code lets a device act as you in your campaigns. Only paste it on your own devices. Never send it to anyone, not even your GM." },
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
            "Weaver has no server and collects nothing. Your data stays on your devices, plus the folder or Firebase project you choose. That storage is yours, under the terms of the company that runs it.",
            "What Weaver puts in shared storage is scrambled with a key that's only in your campaign file: someone browsing the folder or Firebase can't read it.",
            "Each piece is also stamped by the person who wrote it, so nobody can pretend to be the GM or overwrite someone else's character.",
            "Your session notes, your books and your settings never leave your device.",
          ],
        },
      ],
    },
  ],
};

export default en;
