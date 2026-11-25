# Liminal Space Test [agent-decided]

*Work in progress · grown from `gdd-template.md`*
*Doc: `▓▓▓▓▓▓▓▓▓▓` · every section written · Matt decided the promise, the loop, the pillars, the comparables, winning an area, the quota, the apartment computer and what dying costs; the rest is Claude's draft, marked `[agent-decided]`, waiting for his yes or his changes · ⚑ submission bar covered*

| | |
|---|---|
| Public experience title | Liminal Space Test [agent-decided]. IP & Content Policy self-check: `TBD: not discussed yet` |
| Deployment target | `TBD: not discussed yet` |
| Studio / team name | `TBD: not discussed yet` |
| Date | 23 November 2026 |
| Contact (Discord + email) | `TBD: not discussed yet` |

---

## 0. TL;DR

| | |
|---|---|
| **Player promise** | You live behind the walls of a dead mall. You carry what you find home to sell, before the mall changes and takes it back. |
| **Primary player** | For players who already enjoy extraction and scavenging games such as Lethal Company, arriving alone or with a friend, looking for a tense ten-minute run. [agent-decided] |
| **Current status** | Playable core-mechanic prototype in the editor: a generated mall, monsters that chase, and a mall that changes into a new one for all players at once, synced by the server. How long a mall stays will depend on the size of the space. Not built yet: items, carrying, selling, upgrades and the apartment. No public link yet. |
| **Requested round** | `TBD: not discussed yet` |
| **Live at end of the round** | You leave your apartment, bring items home from an area that changes when its time runs out, sell them on a stock market shared with every other tenant, and buy your first upgrades. [agent-decided] |

---

## 1. Player Promise

**One-line promise**

> You live behind the walls of a dead mall. You carry what you find home to sell, before the mall changes and takes it back. [agent-choices ✓]

**One familiar comparison.**

It's like Lethal Company, but you live in the building and any player can make it change. [agent-decided]

---

## 2. First Minutes & How to Play

| Time | Player experience |
|---|---|
| **0–5 seconds after control** | You wake in bed in a bare apartment. There is only the bed and a computer, its screen glowing. One door stands open onto a lit corridor. [agent-decided] |
| **5–10 seconds** | You walk down the corridor. Lift doors open onto a huge, empty mall. A record glows on the floor just inside. [agent-decided] |
| **10–60 seconds** | You pick it up. Your backpack shows 1 of 3. A short hint says "Take it home". You carry it home, sell it on the computer, then drop it off in the hallway outside your door: a chime, and cash appears. Another tenant runs past with their arms full. [agent-decided] |
| **1–3 minutes** | You go further in, fill your backpack in a shop and get home. You sell all three and drop them off. The computer shows the price of records falling. [agent-decided] |
| **3–10 minutes** | You hear a monster and choose: one more shop, or home. You buy more backpack space. A message tells everyone a key has been unlocked. [agent-decided] |
| **Natural stopping point** | Your cash and upgrades are saved. Your computer shows how much of this area's quota is left. [agent-decided] |

**Player-facing How to Play**

- Find items, avoid monsters, carry them home. [agent-decided]
- Sell for cash, buy upgrades. [agent-decided]
- Other tenants move prices and reset the mall. [agent-decided]

*The 5/10 rule is untested.* [HYPOTHESIS H1-02]

---

## 3. Core Loop

| # | Step (verb) | What the player does (Player input → what they see or hear → what changes) | Why do it again? |
|---|---|---|---|
| 1 | Search | You walk out of your apartment, down the corridor and through the lift area into the mall, and look through its places for items: records, jewellery, guns and more. All the while you avoid the monsters that patrol it: they chase you when they see you and give up when they lose sight of you. | Every area is laid out differently, and the shared prices tell you what is worth finding today. [agent-choices ✓] |
| 2 | Grab | You pick up what is worth taking. Your backpack only holds so much. [agent-choices ✓] | Your backpack is small, so every pick is a choice about what to leave behind. [agent-choices ✓] |
| 3 | Carry back | You carry the items back to your apartment, still avoiding the monsters. An item only counts once it is there. [HYPOTHESIS H1-01] If a monster catches you, you die. Everything you carry stays where you fell, marked by your beacon, including your bags and upgrades. You can go back and grab your things from the beacon, but every other player can grab them too. Respawning costs you cash, unless you have none, and then it is free. How much it costs: `TBD: not discussed yet`. What is stored in your apartment, and the upgrades to the apartment itself, are never dropped. [agent-decided] If the area changes while you are still out, you pass out and wake up in your apartment, and you lose everything you were carrying. | Nothing is yours until it is home. Monsters, the clock and the key can all take it from you. [agent-choices ✓] |
| 4 | Sell and drop off | You sell your items on the computer in your apartment, which is how you talk to Liminance. This sells them to Liminance for cash. You then drop those items off in the hallway just outside your apartment. From there they are packaged up and sent out. Whether you are paid at the computer or at the drop-off: `TBD: not discussed yet`. There is a stock market for each item, and its price depends on how much of it has been sold. The market is shared by everyone in the World: every sale lowers the price of that kind of item a little for all players, prices climb back over time, and each new area raises a few kinds. [agent-choices ✓] This stops players selling the same things every time. [HYPOTHESIS H2-01] | Cash now, and your sale moves the price for everyone. [agent-choices ✓] |
| 5 | Upgrade | You spend cash on upgrades. Backpack space is the one thing you keep. Everything else you get is a consumable that works like a perk: an energy drink for movement speed, an item that repels monsters, and so on. Upgrading your room is a mechanic of its own. The current thinking is that you pay more to move up to a bigger room. `[OPEN: Matt to confirm bigger rooms as the room upgrade]` Your apartment starts with just a bed and the computer, and upgrading it adds storage racks so that you can store items. Until you have a rack, you have to sell what you bring home to Liminance straight away. A display wall in the apartment shows your rarest finds. [agent-choices ✓] | Each upgrade opens a new decision on the next run. [agent-choices ✓] Every dollar spent is also a dollar not saved towards getting out. [agent-decided] |

| | |
|---|---|
| **One complete loop takes** | `TBD: measuring it once the carry-home loop is playable`. A run will be longer than 90 seconds, so the earlier payoff is each pick-up: a sound and the bag filling. [agent-decided] |
| **Decision, challenge, or expression** | Go home now with a little, or push deeper for more. [agent-choices ✓] Each area gives you a quota of your own: an amount of items that depends on the size of the area and on your level. One area is one day. You win the area by passing your quota. When you do, you get cash for the value that has passed your quota, and a key is unlocked for the whole area that anyone can grab. If you miss your quota, Liminance takes part of your pay for that day. There is no way to lose: you just make less money. You are paid per item, so the more items you grab, the more you make. How long an area stays before it changes also depends on its size. Grab the key and take it to the control room to change the area early. It is mainly there to mess with people: the whole map is told when the key has been unlocked. Turning it also resets a mall that has been picked over, because items do not come back while the area lasts, and it pays a reward. A short warning sounds before the change. [agent-choices ✓] Fire a gun to drive a monster off and scare it for a few seconds. It never kills. Each shot uses ammo found in the mall, and guns and ammo can be sold instead of used. [agent-choices ✓] |
| **Shortest satisfying visit / typical session** | `TBD: measuring it once the carry-home loop is playable` |
| **Why repetition 10 differs from repetition 1** | Each area is a new layout, other tenants have moved the prices since your last run, and your equipment lets you make choices you could not make before. [HYPOTHESIS H2-02] |

**Pillars**

1. Nothing is yours until it is home.
2. Running and hiding from creatures.
3. Collecting items for Liminance.

---

## 4. Why Players Come Back

### 4.1 The next-day (D1) sentence

> "A player who enjoyed their first session returns the next day (D1) because Hook 1, a new area with a new quota of their own, starts at `TBD: how long an area lasts depends on its size and is not set yet`."

### 4.2 The progression chain

| Moment | What persists or has been built? | What becomes possible next? | How can another player tell? |
|---|---|---|---|
| **End of first session** | Cash, more backpack space, and perhaps a first storage rack in an apartment that began with only a bed and a computer. [agent-decided] | Deeper runs, a higher quota as your level rises, and, once you have a rack, keeping items instead of selling them straight away. [agent-decided] | Your name appears on the leaderboard in the lift lobby. [agent-decided] |
| **End of first week** | More backpack space, several storage racks, and a display wall with some of the item kinds on it. [agent-decided] | Longer runs with consumables to help, and holding stock for the right price. [agent-decided] | The leaderboard shows your apartment level and how many kinds you have found. [agent-decided] |
| **Week 3+: what takes more than two weeks?** | Your cash, saved towards the 1 million dollars Liminance asks to extract you. This is the main goal and it will take months. Also the full display wall: one of every kind of item, including the rare ones. [agent-decided] | When you reach 1 million dollars you "escape", and then you start again as a new character. What the new character keeps besides the award: `TBD: not discussed yet` | You get an award on the leaderboard. |

It is Saturday. Your level is higher now, so your quota is bigger than it was on Monday. You open an energy drink and skip the nearest shops for the jewellers at the far end. On the way home the key warning sounds, and you run. [agent-decided]

You have a level. The higher your level, the higher your quota. How you gain levels: `TBD: not discussed yet`.

Cash is earned only by selling items to Liminance, per item, and is spent on upgrades and on respawning, or saved towards the 1 million dollars. Liminance also takes part of your pay when you miss a quota. The main abuse risk is players or second accounts selling in turns to push a price up or down, so every price has a floor and a ceiling and moves only a little per sale. [agent-decided]

### 4.3 Two return hooks

| Selected hook | Exact trigger or timing | What the player anticipates | Reminder channel + no-reminder fallback |
|---|---|---|---|
| **1.** A quota of your own in every area | Each area gives you a quota that is just for you. It is per area, not per calendar day: one area is one day. The higher your level, the higher it is. A new quota starts when the area changes, and how long an area lasts depends on its size. | Passing the quota: cash for the value that has passed it, and unlocking the key. Missing it: Liminance takes part of your pay for that day, and you just make less money. | No reminder channel planned. Fallback: your quota and how much of it is left are shown on the computer in your apartment. [agent-decided] |
| **2.** Collection: the display wall [agent-decided] | Each new kind of item can be placed on the wall instead of sold. The wall shows how many kinds are found out of the total. [agent-decided] | The next missing kind, and choosing whether to sell a rare find or keep it. [agent-decided] | No reminder channel planned. Fallback: the gaps on the wall are the first thing they see when they wake in the apartment. [agent-decided] |

---

## 5. Social by Design

| | |
|---|---|
| **The repeatable social loop** | Player A passes their quota, which unlocks a key that everyone is told about → Player B chooses to grab the key and head for the control room, or to keep collecting → the area changes for all of them → a new area and new quotas give them a reason to meet again at the lifts. [agent-decided] |
| **The disappearance test** | The prices would only drift on their own and nobody but you would ever find the key. The game would still play. It is a solo game with strong social evidence around it. [agent-decided] |
| **From strangers to a group** | There are no groups or roles to join. Everyone enters through the same lift lobby, and the key message and its warning sound tell everyone what is happening without words. [agent-decided] |
| **Recognition & continuity** | You first see another tenant's name on the leaderboard in the lift lobby and in the message that says who found the key. The board keeps each tenant's apartment level and number of kinds found between visits. [agent-decided] |
| **Quiet hours & player counts** | When few people are online, a solo player can do the whole loop. Social play becomes viable at 2 players; the ideal group is 4 to 8; the v1 tested maximum is 10 players. A solo arrival meets others through the shared prices. [agent-decided] They also meet them through beacons: the things a dead tenant dropped can be taken by anyone. |
| **Drop-in / drop-out** | A late arrival walks straight into the mall and starts carrying. Nobody depends on anyone else staying. The only way to spoil it is to turn the key, which is part of the game and comes with a warning. [agent-decided] |
| **Visible play (the bystander test)** | You see a tenant running for the lifts with their arms full and a monster behind them. [agent-decided] |
| **Shareable play (the memorable moment)** | The key warning sounds and three tenants sprint for the lifts with full bags. [agent-decided] |
| **Bring-a-friend** | When a far shop holds more than your backpack can carry, you want a friend to haul with you. With two, one can draw the monster away while the other carries. [agent-decided] |

---

## 6. Mobile-First

**Every core-loop verb on touch.**

| Core-loop verb | How it works with touch controls |
|---|---|
| Search | Move with the joystick and drag to look. Items glow, so there is nothing to read. Avoiding a monster is only moving: you go round it or get out of its sight. [agent-decided] |
| Grab | One large action button appears when you are near an item and takes the nearest one. [agent-decided] |
| Carry back | Only moving. The backpack count stays on screen. [agent-decided] |
| Sell and drop off | At the computer, one large button sells everything you carry, and each item shows its price. At the drop-off in the hallway, the same action button hands the items over. [agent-decided] |
| Upgrade | A list of large buttons on the computer in the apartment. On a run, each consumable you carry is one large button. [agent-decided] |

**UI plan.**

One action button at the bottom right that changes with what is in front of you (Grab, Sell, Buy). The backpack count and the clock sit at the top centre, and nothing you need is in a top corner. [agent-decided]

**Performance.**

`TBD: measuring frame rate on desktop and on a named phone at 10 players once the loop is playable`. The mall covers 12 by 12 parcels and averages about 0.74 million triangles.

**Desktop-only dependencies.**

`TBD: checking the Desktop vs Mobile Feature Gap tracker for the lights, fog, first-person camera and server sync the scene uses, and that a scene can change a player's movement speed on both`

---

## 7. World, Look & Story

**Story / world**

Liminance is the CEO of a company that sends items out to people all over the world, and he has created these realms, a pocket dimension, for you to collect his stock from. He tells you he can extract you for 1 million dollars, and that is your main goal: reach it and you "escape", only to start again as a new character.

**Visual direction.**

The mall looks abandoned for twenty years, with almost nothing left in its rooms. Some rooms are large and some are small, so there is variety. Items glow so that they read on a small screen, and what a tenant carries is visible in their arms. The signature image is one lit object alone on an empty shop floor, seen through a body camera lens. [agent-decided] Your apartment is one of a row of doors on a corridor, like a hotel, and yours is behind the first door. It is a decent size, starts with only a bed and a computer, and fills with storage racks and upgrades as you buy them.

---

## 8. Audience & Comparables

**Primary player + arrival context**

> For players who already enjoy extraction and scavenging games such as Lethal Company, arriving alone or with a friend, looking for a tense ten-minute run. [agent-decided]

**How the first group arrives**

`TBD: not discussed yet`

**Deliberately not for**

Players who want to fight and kill monsters. [agent-decided]

### Comparables

| | Comparable A: Lethal Company | Comparable B: Escape from Tarkov |
|---|---|---|
| What we observed works | A crew carries scrap out of abandoned sites and sells it to "the Company", whose buying rate changes day to day. Most monsters cannot be fought head on. [agent-choices ✓] | You lose what you carry if you die. Between raids you upgrade a hideout, and players trade on a shared market where prices move. [agent-choices ✓] |
| What does not fit our audience or context, and why | It needs a ready-made group of friends on voice chat. A stranger arriving alone has little to do, and a dead player sits out the rest of the round. [agent-choices ✓] | It is punishing and slow. Raids are long, a death can cost hours of gear, and a newcomer on a phone with ten minutes would get nowhere. [agent-choices ✓] |
| What we will do differently | No lobby and no crew needed. You walk out of your own front door into a mall other tenants are already in, alone or not. [agent-choices ✓] | You can go back to your beacon for what you dropped, if nobody gets there first. Your apartment and everything stored in it are always safe, and a run can be a few minutes. [agent-decided] |

---

## 9. 4 Week Plan (v1 scope)

| Week | What is playable / done |
|---|---|
| 1: Prototype definition | Items appear in the mall. You pick them up into a small backpack, carry them home, sell them on the computer and drop them off in the hallway outside for cash. The apartment, with its bed and computer, and the corridor replace the base room. [agent-decided] |
| 2: Core interaction + first-group test | Dying leaves your things at a beacon and costs cash to respawn, and the change of area makes you pass out. The stock market on the computer works for all players. Playtest with 2 or more players. [agent-decided] |
| 3: Core systems refinement | Backpack space, the first two consumables (energy drink, monster repellent) and storage racks, the key, the control room and its warning, the leaderboard, the quota and winning an area. [agent-decided] |
| 4: Playable prototype, final design direction (mobile playtest) | Touch controls with the single action button, a sound and a tooltip on every action, the display wall, price tuning, and a playtest on a phone. [agent-decided] |

**What keeps the experience changing after launch**

- Without building a new level, each area is replaced by a new one when its time runs out, and every player gets a new quota with it. [agent-decided]
- If an update is skipped, the generated mall and the shared market still create variation. [agent-decided]
- Progression resets only when you reach 1 million dollars and "escape": you start again as a new character and keep your award on the leaderboard. A new or returning player can contribute or compete meaningfully within `TBD: measuring the time to a first sale in the Week 2 playtest` minutes through selling at the same shared prices as everyone else. [agent-decided]
- One player behaviour that would change what we build next: whether tenants turn the key the moment they find it, or hold on to it. [agent-decided]

**Not building in v1**

1. Guns as something you fire. In v1 guns and ammo are only loot to sell. This comes back first in v2. [agent-decided]
2. Visiting other tenants' apartments. The leaderboard in the lift lobby stands in for it. [agent-decided]
3. Any consumable beyond the energy drink and the monster repellent. [agent-decided]

**Top risk + fallback.**

The mall is too heavy for phones at 12 by 12 parcels. Plan B: generate a smaller mall for everyone, which the generator already supports, and keep the rooms as sparse as they are now. [agent-decided]
