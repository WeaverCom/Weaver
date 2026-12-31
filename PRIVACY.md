# Privacy policy

_Last updated: 30 December 2026_

Weaver is a free, open-source app for tabletop role-playing games. This policy covers the desktop app, the
portable version and the website ([weavercom.github.io](https://weavercom.github.io/)).

## In short

- **We collect nothing.** Weaver has no account, no server of ours, no analytics, no telemetry and no
  advertising. The only exception is if you choose to donate (see [Donations](#donations)).
- **Your data stays on your device**: characters, campaigns, packs, settings and API keys are stored locally
  (in the app's data folder, or in your browser's storage on the website). You can protect them with a
  password, so they're stored encrypted and open only with it (see [Your choices](#your-choices)).
- **Data leaves your device only through features you turn on**, and it goes to services you choose, not to
  us. The one exception is the update check, described below, which you can switch off.

## What can leave your device, and where it goes

| Feature | When | What is sent | Who receives it |
|---|---|---|---|
| Update check | Desktop and portable versions, about once a week, on by default; can be turned off in Settings | A request for the latest release, which includes your IP address | GitHub |
| AI assistant and AI translation | Only after you add your own API key and use them | Your messages, plus the character sheet, its story and the pack content needed to answer | The AI provider you chose (for example Anthropic, OpenAI, Google, OpenRouter, or a server you run) |
| Campaign sync with Firebase | Only if your GM sets it up and you join | Your display name, an anonymous sign-in ID and your campaign data, encrypted with the campaign key | The GM's own Firebase project (Google) |
| Tonight's table | Only while your GM keeps a table open and you sit at it | Your display name, your character and what you do in the game, encrypted | The GM's device, directly over your local network. Nothing goes through the internet, to us or to anyone else |
| Personal sync | Only if you link your own Firebase project or choose a sync folder | Your data, encrypted (with your password too, when protection is on) | Your own Firebase project (Google), or the folder service you chose |
| Shared campaign folder | Only if your GM uses one | Campaign files, encrypted | The folder service you and your GM use (for example Google Drive, Dropbox, OneDrive) |
| Add a session to Google Calendar | Only when you click it | The session's title, campaign name, time and note, in the link that opens | Google |
| Pack and campaign lists | Only when you press "Look for packs", open "Find campaigns online" or look for a campaign's missing packs, or install one | A request for the pack lists and pack files, which includes your IP address | GitHub, which hosts Weaver's community list, and whoever hosts any other list you added |
| Share a campaign or a pack online | Only when you send the form on GitHub yourself: Weaver only saves the file and opens the page | The file you add: the pack, or the campaign and the heroes whose players said yes. It and your GitHub name are public | GitHub, and everyone |

Each of these services handles your data under its own terms and privacy policy. We have no access to it:
your API keys are sent only to the provider they belong to, and Firebase projects belong to the GM or to you,
not to the Weaver project.

## The website

The website runs entirely in your browser and is hosted on GitHub Pages. GitHub may log technical data such
as your IP address when it serves the pages; see
[GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
The website sets no cookies of its own and loads no third-party trackers.
While it's open, it looks for a new version of itself at the same address from time to time; nothing about you
is sent.

## Donations

Weaver links to a Ko-fi page, [Buy me a Dice Set](https://ko-fi.com/superbgpr), for anyone who wants to support it. Donating is
optional and unlocks nothing in the app. If you donate, Ko-fi and its payment providers (such as PayPal or
Stripe) process your payment under their own privacy policies. Ko-fi shares with the maintainer the name,
email address and message you give with the donation; these are used only to thank you and keep payment
records, are never added to the app or shared, and are kept only as long as tax or payment rules require.

## Your choices

- You can use Weaver fully offline, with every feature above left off.
- You can turn off the automatic update check in Settings.
- You can protect your data with a password (Settings → Password). Your characters, campaigns, notes,
  chats, identity and your own packs are then stored encrypted, and so are your sync folder and backups.
  Only your password or your personal recovery code opens them: nobody else can, including the Weaver
  project, so we can't recover your data if you lose both.
- Tonight's table and joining one ask for your camera, to read the code on the other screen. The picture is
  looked at on your device and is never kept or sent. You can refuse, and paste the code instead.
- Audio files you add for your campaign's sounds stay on this device. With a password, their names are
  encrypted, but the audio itself is not, and backups leave it out.
- Each time you save a file to pass on (a character, a campaign, a pack, a backup), you choose whether it
  needs a password to open. We can't recover that password either.
- You can remove your data at any time by deleting it in the app, clearing the website's data in your
  browser, or uninstalling the app and deleting its data folder.
- For data held by an AI provider, Firebase, a folder service or a registry host, use that service's own
  tools or contact it directly.

## Children

Weaver collects no personal data from anyone, children included. Features that send data to third parties
are subject to those services' age requirements.

## Changes

If this policy changes, the new version will be published in this file, with a new date at the top. The
history of every change is visible in the repository.

## Contact

Questions about this policy: open an issue at
[github.com/WeaverCom/Weaver/issues](https://github.com/WeaverCom/Weaver/issues) or write to
theweavercom@gmail.com.
