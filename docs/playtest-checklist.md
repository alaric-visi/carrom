# Playtest checklist

Run through this after gameplay changes. Most of it is also covered by automated tests; the **How checked** column says which, and what still needs a person.

Legend: ✅ passed in the latest check (Phase 7) · 👤 needs a person to judge feel, or a real device

## Starting a game

| Check | How checked | Result |
|---|---|---|
| First load shows the title screen; Two Players or Play the Computer opens New Game with that mode chosen; Start shows the player cards and "Player 1's turn" | Playwright (`smoke.spec.ts`, `flow.spec.ts`) | ✅ |
| New Game opens a dialog; Computer appears only for Vs computer, Match only for Standard, Shot clock and Rules hidden for Practice; it opens with the last game's choices | By eye in the browser | ✅ |
| Cancel or Escape goes back to the pause menu and the game carries on | Playwright (`modes.spec.ts`) | ✅ |
| Practice shows "Pocketed · Shots" and has no opponent | Playwright | ✅ |

## Playing the computer

| Check | How checked | Result |
|---|---|---|
| On its turn the computer shows "thinking", slides the striker, draws back with a short guide and shoots | Playwright (with the production security policy) and by eye | ✅ |
| The camera stays on your side throughout | By eye | ✅ |
| You can't grab the striker or replay during the computer's turn | Code review; unit tests for the store | ✅ |
| Starting a new game mid-turn stops the computer cleanly | Unit test (`computerPlayer.test.ts`) | ✅ |
| Medium beats a random player at least 95% of the time | `npm run test:ai`: 30/30 casual, 20/20 standard | ✅ |
| Easy reliably takes straight pots | Unit test: at least 8 in 10 (98% over 50 seeds) | ✅ |
| Easy feels beatable, Hard feels strong but fair | Measured pot rates: about 45%, 65% and 75% of shots | 👤 |

## Rules

| Check | How checked | Result |
|---|---|---|
| Standard: toss message, white breaks, scoreboard shows coins left and match points | Playwright and by eye | ✅ |
| Every foul and queen case (striker pocketed, last coin before the queen, opponent's last coin, queen too early, cover and failed cover, penalty owed and paid back) | Unit tests (`resolveShot.test.ts`, `standardRules.test.ts`) | ✅ |
| Returned and penalty coins go back on a free spot at the centre | Unit tests | ✅ |
| Board summary: winner, coins left, queen bonus, match score; Next Board alternates the break and keeps match points | By eye, and unit tests for scoring | ✅ |
| A full match to 25 plays through to "won the match" and Rematch | Unit tests for match scoring | 👤 play one through |

## Placing and aiming

| Check | How checked | Result |
|---|---|---|
| A striker touching a coin shows a red ring and "Move the striker clear of the coins", and can't be shot | By eye; unit tests for the store | ✅ |
| Full guide: dotted path off cushions, ghost striker at first contact, coin direction, red path when the striker would be pocketed | By eye; unit tests (`predict.test.ts`) | ✅ |
| Basic guide shows a short straight line; Off shows nothing (the power ring and percentage stay) | By eye | ✅ |
| The guide's path matches where the striker really goes | Same physics code on a copy of the board, so it matches exactly | 👤 confirm by feel |
| No stutter on the first aim of a game | Guide meshes are mounted from the start, so their shaders compile at load | 👤 on a low-end phone |

## Match flow and extras

| Check | How checked | Result |
|---|---|---|
| Shot clock counts down, turns red at 5 s, and "Time's up!" passes the turn | Playwright | ✅ |
| Replay plays the last shot again, then puts back the same board and turn | In the browser via the store | ✅ |
| Stats count boards against each difficulty, winning streaks, two-player boards and practice records, and survive a reload | Unit tests (`stats.test.ts`), Playwright for the dialog | ✅ |

## Feel and devices

| Check | How checked | Result |
|---|---|---|
| Fast coins hitting a pocket off-centre can rattle out; slow ones drop | Unit tests (`step.test.ts`) | 👤 does it feel right? |
| Shot strength range feels right with mouse and touch | Physics values unchanged except the 3:1 mass ratio | 👤 |
| Tuning sliders (`npm run dev`, add `?tuning` to the URL; top right, folded) change the feel live | By eye | ✅ |
| Desktop, Android portrait and Android landscape | Playwright: 140 passed | ✅ |

## Phones and tablets

| Check | How checked | Result |
|---|---|---|
| The whole board, pockets and frame included, fits the screen from 320 × 568 to 4K, portrait and landscape, with nothing under the controls | Playwright (`layout.spec.ts`, twelve sizes); by eye at 320 × 568, 568 × 320, 375 × 812, 844 × 390 and 1280 × 720 | ✅ |
| Turning the phone eases the camera to the new view rather than jumping | The rig eases tilt, distance and offset; the fitted end pose is unit-tested | 👤 on a phone |
| The striker slider under the board places the striker, and goes the right way on player 2's turn | Playwright (`touch.spec.ts`); by eye | ✅ |
| Dragging sideways anywhere on the board places the striker | Playwright, real touch events | ✅ |
| Pulling back from away from the striker aims and shoots; the finger never covers the striker | Playwright, real touch events | ✅ |
| Letting go before the pull is long enough cancels ("Pull back further, or let go to cancel") | Playwright, real touch events; unit tests for the prompt | ✅ |
| Moving slowly fine-tunes the aim without feeling sluggish when you move normally | Unit tests for the gesture | 👤 does it feel right? |
| Vibration when the shot is armed, on the shot and on a pot (Android; its own switch in Settings since Phase 6) | Unit tests | 👤 on an Android phone |
| Buttons are easy to hit with a thumb, and text is readable | All buttons at least 44 px, text at least 14 px | 👤 on a phone |
| Nothing is drawn while the board is still (battery) | Playwright: 0 frames drawn while idle | ✅ |
| Slow phones drop to a lower quality tier instead of stuttering | Playwright with a slowed frame loop: steps from medium to low | 👤 on a low-end Android |
| Losing the graphics (another app takes the GPU) shows a message and recovers | Playwright with `WEBGL_lose_context` | ✅ |
| A slow connection shows "Setting up the board..." and the buttons work meanwhile; a failed load offers Reload | Playwright, holding back and failing the 3D chunk | ✅ |
| Real phones and tablets: a low-end Android, an iPhone at 120 Hz, an iPad | Not possible here | 👤 |

## Look and sound (Phase 5)

| Check | How checked | Result |
|---|---|---|
| Every theme looks right, evening and daylight, on every quality tier | Visual tests (`npm run test:visual`, eight pictures); gallery in [baseline/phase-5/after/](baseline/phase-5/after/); by eye | ✅ |
| Markings stay readable on every theme, and white and black coins differ by shape (rings, dot) as well as colour | Unit tests for contrast (`themes.test.ts`); by eye | ✅ |
| Pieces sink into the pockets and the pouch sags | Frame-by-frame screenshots of a pot | ✅ |
| Hard hits kick up a small powder puff; a fast striker leaves a faint trail; very hard hits shake the camera a little | Unit tests (`effects.test.ts`); frame-by-frame screenshots of a break | ✅ |
| With reduced motion turned on in the device settings: no sinking, puffs, trail, shake or queen pulse | Unit tests | 👤 on a device with the setting on |
| The queen glows gently while it waits to be covered | By eye | 👤 |
| Draw calls stay in budget through a whole shot on every tier | Playwright (`performance.spec.ts`): 22 on high and medium, 16 on low (with the Phase 6 power ring) | ✅ |
| Coin clacks, rail knocks, pocket drops and the striker flick sound natural, vary from hit to hit, and a full break never distorts | Unit tests; rendered offline and measured (break peaks at about half of full scale) | 👤 have a listen |
| Sound comes back after a phone call or a trip to the home screen on an iPhone | Resumes on the next touch, and on returning to the tab | 👤 on an iPhone |
| Brass, lacquer and wood look convincing on a real phone screen | Not possible here | 👤 |

## Screens and flow (Phase 6)

| Check | How checked | Result |
|---|---|---|
| Pause (the button, Escape, P, or leaving the tab) stops the shot clock, the pieces and the computer; Resume carries on exactly where it was | Playwright (`flow.spec.ts`); unit tests for the store | ✅ |
| Restart, New Game and Main Menu ask first once a shot has been played, and not before | Playwright | ✅ |
| Rematch, Change Settings and Main Menu on the end-of-match summary | By eye | 👤 play a match through |
| The winning shot replays in slow motion with the camera circling; Skip Replay goes straight to the result; nothing replays with reduced motion | Unit tests for the store | 👤 does it feel like a celebration? |
| The turn banner shows on each handover and new board (not in practice); the result of each shot shows over the board, then goes when you start aiming | By eye | ✅ |
| Player cards: colour chip, score, coins left or match points, queen status, and a ▶ on the player to shoot | Unit tests (`statusText.test.ts`); by eye | ✅ |
| The power ring fills from the shot's direction and goes green to red; the percentage shows beside the prompt | Unit tests (`powerFill.test.ts`); by eye | ✅ |
| A browser without WebGL 2 explains why there's no board, and the menus still work | Playwright, with WebGL switched off | ✅ |

## Lesson and help (Phase 6)

| Check | How checked | Result |
|---|---|---|
| Learn to Play: slide, aim, power, shoot, pot, one step at a time, each read out; a miss asks for another go | Playwright (`lesson.spec.ts`, by keyboard); unit tests (`lesson.test.ts`) | ✅ |
| The lesson's shot pots the coin cleanly (no striker in the pocket) at any power, and a degree or two of error still pots it | Unit tests at five powers; measured over ±3° | ✅ |
| Finishing or skipping the lesson is remembered; the title screen then leads with the modes | Playwright | ✅ |
| How to Play is clear to someone who has never seen carrom | Not possible here | 👤 |

## Settings (Phase 6)

| Check | How checked | Result |
|---|---|---|
| Every setting applies at once and survives a reload | Playwright (hand, colours, motion); unit tests for saving and reading back | ✅ |
| Volume changes the effects' loudness; off silences them | Unit tests for the engine | 👤 have a listen |
| Vibration has its own switch | Unit tests | 👤 on an Android phone |
| Left-handed puts the striker slider on the left, and in wide landscape swaps the side panels | By eye | ✅ |
| Camera: follows the turn, stays put (pass-and-play), or top-down; the slider and arrow keys follow the view | By eye | 👤 in a two-player game |
| Graphics: Auto steps down on a slow device; a fixed tier stays put | Playwright for the governor (Phase 4) | ✅ |

## Accessibility (Phase 6)

| Check | How checked | Result |
|---|---|---|
| axe-core WCAG 2.2 AA: title screen, game while aiming, pause, settings, how to play, stats and new game, in daylight and evening colours | Playwright (`a11y.spec.ts`) | ✅ |
| Keyboard alone: title screen to a shot; Escape closes each dialog in turn and gives the keyboard back to the board; a too-gentle shot is announced, not taken | Playwright (`keyboard.spec.ts`) | ✅ |
| A whole game by keyboard alone, through the board summary and Rematch | Every control is covered above; the summary's buttons are ordinary buttons and take focus | 👤 play one through |
| Focus is always visible, and never lost behind a dialog | By eye; Playwright checks focus returns | ✅ |
| Results don't depend on colour: toasts have ✓/✕ icons, a blocked striker says so, the queen reminder has ♛, the aim guide's danger path uses larger dots | By eye | ✅ |
| With a screen reader (VoiceOver, TalkBack or NVDA): shot results, turn changes, board results, the shot clock at 5 s and each lesson step are read out, once each | Announcer wired and checked in Playwright | 👤 with a real screen reader |
| `?pseudo` in `npm run dev` shows no unaccented text anywhere | By eye | 👤 one pass |

## Newcomer usability test (Phase 6 exit)

Sit 3-5 people who have never played carrom in front of the game, on a phone or a laptop, and say only "have a go". Don't help unless they are stuck for a minute. Note:

| Question | Result |
|---|---|
| Do they find and finish Learn to Play without help? How long does it take? | 👤 |
| After the lesson, can they start a game against the computer and take a turn? | 👤 |
| Do they understand whose turn it is, which colour is theirs and what the queen is for? | 👤 |
| Where do they hesitate or tap the wrong thing? | 👤 |
| Would they play again? What would they change? | 👤 |

## Online play (Phase 7)

Needs a game server running and a site built with `VITE_ONLINE_URL` (see [online.md](online.md)). For the 👤 rows, use two real devices on different networks, such as a phone on mobile data and a laptop on Wi-Fi.

| Check | How checked | Result |
|---|---|---|
| Invite a Friend: the link copies (and shares, on a phone), the friend's device opens straight into the game, and the invite code leaves its address bar | Playwright (`online.spec.ts`), two browsers | ✅ |
| A shot ends with the same pieces, scores and turn on both devices | Playwright, and a unit test that the browser's and the server's playouts match to the last bit | ✅ |
| The opponent's shot is shown being placed, drawn back and struck, not just appearing | By eye, two tabs | ✅ |
| Find an Opponent pairs two players who chose the same rules, match length and clock | Playwright | ✅ |
| Reloading mid-game takes the same seat back, scores unchanged | Playwright | ✅ |
| Leaving mid-match asks first, and the other player is told they win | Playwright | ✅ |
| A link to a game that has gone says so, with Try Again and Main Menu | Playwright | ✅ |
| The shot clock runs out on the server and passes the turn on both devices | Server tests, and by eye in two tabs | ✅ |
| Turn on airplane mode for 10 s mid-game: "Reconnecting...", then the game carries on; the other device shows the countdown, then "Your opponent is back" | Unit and server tests cover the protocol | 👤 on a phone |
| Lock the phone for 30 s on your turn, then unlock: the board catches up at once | Unit tests (a hidden page skips the animation) | 👤 on a phone |
| Stay away for over a minute: the other player wins, and you see "The game ended while you were away" | Server tests | 👤 |
| The opponent's shot looks smooth on a slow phone, and never falls more than 3 s behind | Unit tests (the 3 s catch-up) | 👤 on a low-end Android |
| A screen reader announces the opponent's shots, reconnecting and the opponent leaving | Announcer wired | 👤 with a real screen reader |
| The server's logs show no IP addresses or room codes | Unit tests, and by eye in a manual run | ✅ |
| The Docker image builds and answers `/healthz` | CI (`server-image` job) | 👤 not run locally (no Docker here) |
| Sign in with an emailed code; a wrong code is refused; stay signed in after a reload; sign out | Playwright (`accounts.spec.ts`), codes read from the test server's mail folder | ✅ |
| The sign-in email arrives within a minute, from your sending address, not in spam, on Gmail, Outlook and iCloud | Needs the real email service, with SPF and DKIM set up | 👤 |
| The phone offers to fill in the code from the email (iOS and Android) | `autocomplete="one-time-code"`, numeric keypad | 👤 on phones |
| Signed in on the real domains, the site keeps you signed in, and Play Online says "Playing as …" | Needs the site and server on one domain | 👤 after deploying |
| A rated quick match: each player sees the other's name, and both see their rating change at the end | Playwright (one player leaves: +16 and −16) | ✅ |
| New Name gives a different made-up name | Playwright | ✅ |
| Download My Data saves a JSON file with everything shown | Playwright | ✅ |
| Delete Account removes everything, and signing in again starts afresh | Playwright, and server tests that nothing of the account is left | ✅ |
| The leaderboard lists the top players, marks your row, and tells you how many more games until you're placed | Server tests; Playwright for the "games to go" line | 👤 with real players |
| The server's logs show no email addresses or codes | Server tests, and by eye in a manual run | ✅ |
| The account and leaderboard screens with a screen reader, and at 200% text size | Labelled form fields, table headers, status and alert roles | 👤 with a real screen reader |
| Continue with Google: off to Google and back, signed in, with "Signed in with Google." | Playwright against a stand-in Google (`e2e/fakeGoogle.ts`); server tests for every check on the way back | 👤 with the real Google client, after deploying |
| Cancel at Google: back on the game, "Signing in with Google was cancelled." | Playwright | ✅ |
| Signing in with Google as a Gmail address that already has an emailed-code account uses that account | Account store tests | 👤 with a real Gmail account |
| Google's consent screen shows the game's name, and no "unverified app" warning | Needs the OAuth client published, and brand verification if Google asks | 👤 |
| The Google button looks right in light and dark, on a phone and a desktop | Follows Google's guidelines; checked by eye in screenshots | ✅ |
| The removal warning email arrives, readable, a month before an unused account goes | Retention tests (warned, then removed 30 days later; never removed unwarned) | 👤 with the real email service, by setting `ACCOUNT_RETENTION_DAYS=90` on a test server and moving a test account's `last_seen_at` back |
| An error in the page reaches the server's log as `client.error`, with no email addresses or codes | Playwright and API tests | ✅ |
| With `SENTRY_DSN` set, a page error and a server error appear in the tracker, grouped, with the release | Tracker tests (the envelope, limits, scrubbing) | 👤 with a real Sentry or GlitchTip project |
| Settings → Error reports Off stops reports | Playwright | ✅ |
