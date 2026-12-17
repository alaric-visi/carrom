/**
 * Every piece of text the game shows, in English: the source catalogue that
 * translations copy. Keys say where a message is used; values use the ICU
 * MessageFormat subset in format.ts. Arguments named `who` are `you`,
 * `computer`, `opponent` (online) or `player` (with `number`), so each
 * language can phrase "Your turn" and "Player 2's turn" its own way.
 */
export const en = {
  // The page and the board
  'app.name': 'Carrom',
  'app.tagline': 'Flick the striker. Pocket your coins.',
  'board.label': 'Carrom board',
  'board.role': 'game board',
  'board.keys':
    'Keyboard: left and right arrows move the striker, A and D aim, hold Space to build up power, Enter shoots, Escape pauses.',
  'board.loading': 'Setting up the board...',
  'board.failed': "The board couldn't be shown. Check your connection and try again.",
  'board.noWebgl.title': "3D graphics aren't available",
  'board.noWebgl.body':
    "This browser can't draw the board: WebGL 2 is turned off or not supported. Try an up-to-date Chrome, Edge, Firefox or Safari, or turn on hardware acceleration in your browser's settings.",
  'board.restoring': 'Restoring the graphics...',
  'board.stuck': 'The graphics stopped working.',

  // Buttons used in many places
  'common.reload': 'Reload',
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.start': 'Start',
  'common.on': 'On',
  'common.off': 'Off',

  // Names
  'player.name':
    '{who, select, you {You} computer {Computer} opponent {Opponent} other {Player {number}}}',
  'theme.classic': 'Classic',
  'theme.royal': 'Royal Mahogany',
  'theme.midnight': 'Midnight Luxe',
  'theme.teak': 'Teak & Copper',
  'theme.tournament': 'Tournament',

  // Title screen
  'title.learn': 'Learn to Play',
  'title.learnHint': 'New to carrom? A two-minute lesson.',
  'title.computer': 'Play the Computer',
  'title.twoPlayers': 'Two Players',
  'title.practice': 'Practice',
  'title.online': 'Play Online',
  'title.howToPlay': 'How to Play',
  'title.settings': 'Settings',
  'title.stats': 'Stats',
  'title.leaderboard': 'Leaderboard',
  'title.account': 'Account',

  // The top bar and player cards
  'hud.pause': 'Pause',
  'card.list': 'Players',
  'card.toPlay': 'to play',
  'card.points': '{count, plural, one {# pt} other {# pts}}',
  'card.left': '{count} left',
  'card.matchPoints': '{points}/{target} pts',
  'card.owes': 'owes {count}',
  'card.colour': '{colour, select, white {White} black {Black} other {No colour yet}}',
  'card.queenCovered': 'Has the queen',
  'card.queenAwaiting': 'Cover the queen!',
  'card.practice': 'Pocketed: {pocketed} · Shots: {shots}',

  // The prompt under the board
  'prompt.thinking': 'Computer is thinking...',
  'prompt.computerAiming': 'Computer is aiming...',
  'prompt.opponentTurn': "Opponent's turn",
  'prompt.opponentAiming': 'Opponent is aiming...',
  'prompt.confirming': 'Checking the shot with the server...',
  'prompt.blocked': 'Move the striker clear of the coins',
  'prompt.turn':
    "{who, select, you {Your turn} computer {Computer's turn} opponent {Opponent's turn} other {Player {number}'s turn}} - Drag sideways to place, back to aim",
  'prompt.release': 'Release to shoot!',
  'prompt.pullFurther': 'Pull back further, or let go to cancel',
  'prompt.moving': 'Waiting for pieces to stop...',
  'prompt.replaying': 'Replaying the last shot...',
  'prompt.celebrating': 'The winning shot, again...',

  // The status panel
  'status.power': 'Power: {percent}%',
  'status.powerLabel': 'Shot power',
  'status.shotClock': 'Shot clock',
  'status.seconds': '{seconds}s',
  'status.secondsLeft': '{seconds} seconds left',
  'status.queen': 'Queen needs covering!',
  'status.replay': 'Replay',
  'status.striker': 'Striker position',
  'status.keyHint': '← → place · A D aim · Space power · Enter shoot',
  'keys.tooWeak': 'Too gentle to shoot. Hold Space, or press up, for more power.',

  // Turn banner
  'banner.turn':
    "{who, select, you {Your turn} computer {Computer's turn} opponent {Opponent's turn} other {Player {number}'s turn}}",
  'banner.breaks':
    '{who, select, you {You break} computer {Computer breaks} opponent {Opponent breaks} other {Player {number} breaks}}',

  // What happened on a shot
  'outcome.practiceCleared': 'Board cleared!',
  'outcome.practiceStriker': 'Striker pocketed. No penalty in practice.',
  'outcome.coinsDown': '{count, plural, one {# coin} other {# coins}} down!',
  'outcome.practiceMiss': 'Nothing pocketed. Try again.',
  'outcome.wonBoard':
    '{who, select, you {You} computer {Computer} opponent {Your opponent} other {Player {number}}} won the board!',
  'outcome.foulStriker': 'Foul! Striker pocketed.',
  'outcome.foul': 'Foul!',
  'outcome.foulOpponentLast': "You can't pocket your opponent's last coin.",
  'outcome.foulLastBeforeQueen': 'Your last coin has to wait until the queen is covered.',
  'outcome.returned': '{count, plural, one {# piece} other {# pieces}} returned to the board.',
  'outcome.penaltyOwed': 'A penalty coin is owed.',
  'outcome.queenReturned': 'Queen returned!',
  'outcome.duesPaid': '{count, plural, one {# coin} other {# coins}} paid back as penalty.',
  'outcome.queenCovered': 'Queen covered! +3 bonus points!',
  'outcome.queenPocketed': 'Queen pocketed! Cover it with one of your pieces next shot.',
  'outcome.queenFailed': 'Failed to cover the queen! Queen returned to the centre.',
  'outcome.queenTooEarly': 'Queen returned: pocket one of your own coins before the queen.',
  'outcome.points': '+{count, plural, one {# point} other {# points}}!',
  'outcome.pocketed': 'Pocketed!',
  'outcome.anotherTurn': 'Another turn!',
  'outcome.noPoints': 'No points. Turn passes.',
  'outcome.toss':
    '{who, select, you {You won the toss and break} computer {Computer won the toss and breaks} opponent {Your opponent won the toss and breaks} other {Player {number} won the toss and breaks}} with white.',
  'outcome.breaks':
    '{who, select, you {You break} computer {Computer breaks} opponent {Your opponent breaks} other {Player {number} breaks}} with white.',
  'outcome.timeUp': "Time's up! Turn passes.",
  'outcome.timeUpQueen': 'Queen returned to the centre.',

  // End of a board
  'summary.cleared': 'Board cleared!',
  'summary.took': 'Took {count, plural, one {# shot} other {# shots}}.',
  'summary.won':
    '{who, select, you {You won the {what, select, match {match} other {board}}!} computer {The computer won the {what, select, match {match} other {board}}} opponent {Your opponent won the {what, select, match {match} other {board}}} other {Player {number} won the {what, select, match {match} other {board}}!}}',
  'summary.finalScore': 'Final score: {first} - {second}',
  'summary.left':
    '{coins, plural, one {# coin} other {# coins}} left on the board{queen, plural, =0 {} other { + # for the queen}}: {points, plural, one {# point} other {# points}}',
  'summary.match': 'Match: {first} - {second} (first to {target})',
  'summary.rematch': 'Rematch',
  'summary.nextBoard': 'Next Board',
  'summary.changeSettings': 'Change Settings',
  'summary.mainMenu': 'Main Menu',
  'celebration.skip': 'Skip Replay',

  // Pause menu and confirmation
  'pause.title': 'Paused',
  'pause.resume': 'Resume',
  'pause.howToPlay': 'How to Play',
  'pause.settings': 'Settings',
  'pause.stats': 'Stats',
  'pause.fullscreen': '{on, select, yes {Exit Fullscreen} other {Fullscreen}}',
  'pause.restart': 'Restart',
  'pause.newGame': 'New Game',
  'pause.mainMenu': 'Main Menu',
  'pause.menu': 'Menu',
  'pause.back': 'Back to Game',
  'pause.onlineNote': "The game doesn't pause online: the shot clock keeps running.",
  'pause.leave': 'Leave Game',
  'confirm.title': '{action, select, restart {Restart this game?} other {Leave this game?}}',
  'confirm.body': "The game in progress will end, and it won't count in your stats.",
  'confirm.stay': 'Keep Playing',
  'confirm.go': '{action, select, restart {Restart} other {Leave Game}}',
  'confirm.onlineTitle': 'Leave this online game?',
  'confirm.onlineBody': 'Your opponent will win the match.',

  // New game
  'newGame.title': 'New Game',
  'newGame.mode': 'Mode',
  'mode.pass-and-play': 'Two players',
  'mode.computer': 'Vs computer',
  'mode.practice': 'Practice',
  'newGame.computer': 'Computer',
  'difficulty.easy': 'Easy',
  'difficulty.medium': 'Medium',
  'difficulty.hard': 'Hard',
  'newGame.rules': 'Rules',
  'rules.casual': 'Casual',
  'rules.standard': 'Standard',
  'rules.casualHelp': 'The first coin pocketed picks your colour. 1 point a coin, 3 for the queen.',
  'rules.standardHelp':
    'Tournament-style: a toss, white breaks, the queen needs one of your coins down first, and every foul costs a coin.',
  'newGame.match': 'Match',
  'target.one': 'One board',
  'target.25': 'First to 25',
  'target.29': 'First to 29',
  'newGame.shotClock': 'Shot clock',
  'clock.30': '30 s',
  'clock.15': '15 s',

  // Settings
  'settings.title': 'Settings',
  'settings.sound': 'Sound',
  'settings.volume': 'Effects volume',
  'settings.haptics': 'Vibration',
  'settings.hapticsHelp': 'On phones that support it (most Android phones).',
  'settings.quality': 'Graphics',
  'quality.auto': 'Auto',
  'quality.high': 'High',
  'quality.medium': 'Medium',
  'quality.low': 'Low',
  'settings.qualityHelp': 'Auto starts high and steps down if the board runs slowly.',
  'settings.board': 'Board',
  'settings.uiTheme': 'Colours',
  'uiTheme.system': 'Device',
  'uiTheme.light': 'Day',
  'uiTheme.dark': 'Evening',
  'settings.motion': 'Motion',
  'motion.system': 'Device',
  'motion.reduce': 'Reduced',
  'motion.full': 'Full',
  'settings.motionHelp': 'Reduced turns off shaking, falling pieces, sparks and replays.',
  'settings.camera': 'Camera',
  'camera.follow': 'Follows turn',
  'camera.fixed': 'Stays put',
  'camera.overhead': 'Top-down',
  'settings.aim': 'Aim guide',
  'aim.full': 'Full',
  'aim.basic': 'Basic',
  'aim.off': 'Off',
  'settings.aimHelp':
    "Full shows the striker's path, where it meets a coin and where that coin goes.",
  'settings.hand': 'Controls on the',
  'settings.errorReports': 'Error reports',
  'settings.errorReportsHelp':
    'When something goes wrong, the game tells its server what failed, never who you are, so it can be fixed.',
  'hand.right': 'Right',
  'hand.left': 'Left',

  // Stats
  'stats.title': 'Stats',
  'stats.versus': 'Vs {level, select, easy {easy} medium {medium} other {hard}} computer',
  'stats.wonOf': '{won} won of {played}',
  'stats.streak': 'Winning streak',
  'stats.bestStreak': 'Best streak',
  'stats.twoPlayer': 'Two-player boards',
  'stats.online': 'Online boards',
  'stats.cleared': 'Practice boards cleared',
  'stats.fewest': 'Fewest shots to clear',
  'stats.none': '-',
  'stats.local': 'Saved on this device only.',
  'stats.reset': 'Reset',

  // Lesson
  'lesson.label': 'Lesson',
  'lesson.step': 'Step {step} of {total}',
  'lesson.skip': 'Skip Lesson',
  'lesson.slide':
    'Slide the striker to the left end of your line: drag sideways on the board, use the slider, or press the left arrow.',
  'lesson.aim':
    'Aim at the white coin near the far left pocket: press anywhere on the board and pull back, like a catapult. The shot goes the other way. Keys: A and D.',
  'lesson.power':
    'Pull further back for a harder shot: the ring round the striker fills up. Keys: hold Space.',
  'lesson.shoot':
    'Line the yellow dots up with the pocket, then let go to shoot. Let go near where you started to cancel. Key: Enter.',
  'lesson.watch': 'Watch where the pieces go...',
  'lesson.retry':
    'So close! The striker is back in the middle: slide it left, aim at the coin and try again.',
  'lesson.done':
    "You potted it! That's the game: pocket all your coins before your opponent does. The queen, fouls and scoring are in How to Play.",
  'lesson.playComputer': 'Play the Computer',
  'lesson.keepPractising': 'Keep Practising',

  // How to play
  'howTo.title': 'How to Play',
  'howTo.aimHeading': 'The aim',
  'howTo.aim':
    'Take turns to flick the striker and knock your coins into the four corner pockets. Pocket a coin and you shoot again. Clear all your coins first to win the board.',
  'howTo.shotHeading': 'Taking a shot',
  'howTo.shotPlace':
    'Slide the striker along your baseline: drag sideways on the board, or use the slider under it.',
  'howTo.shotPull':
    'Press anywhere and pull back, like a catapult. The shot goes the opposite way, harder the further you pull. Move slowly for fine aim.',
  'howTo.shotRelease': 'Let go to shoot, or let go near where you started to cancel.',
  'howTo.keysHeading': 'Keyboard',
  'howTo.keysPlace': 'Left and right arrows: move the striker (hold Shift for small steps).',
  'howTo.keysAim': 'A and D: aim left and right (hold Shift for small steps).',
  'howTo.keysPower': 'Hold Space: build up power. Up and down arrows fine-tune it.',
  'howTo.keysShoot': 'Enter: shoot. Escape: cancel the aim, or pause.',
  'howTo.queenHeading': 'The queen',
  'howTo.queen':
    'The red queen is worth 3 points, but only once you cover it: pocket one of your own coins on the same shot or your next one. Otherwise it goes back to the centre.',
  'howTo.foulsHeading': 'Fouls',
  'howTo.fouls':
    'Pocketing the striker is a foul: your turn ends, and under standard rules one of your pocketed coins goes back to the centre.',
  'howTo.rulesHeading': 'Casual and standard rules',
  'howTo.casual':
    'Casual: the first coin you pocket sets your colour. 1 point a coin, 3 for the queen; the most points wins.',
  'howTo.standard':
    'Standard: the winner of a toss breaks with white. You may only pocket the queen once one of your coins is down. Every foul costs a coin. A board scores the coins your opponent has left, and matches go to 25 or 29.',

  // Online play
  'online.title': 'Play Online',
  'online.invite': 'Invite a Friend',
  'online.quick': 'Find an Opponent',
  'online.quickHelp': 'Find an Opponent pairs you with someone who picked the same options.',
  'online.privacy': 'No account needed. As a guest, nothing about you is kept on the server.',
  'online.signedInAs': 'Playing as {name} ({rating}).',
  'online.ratedHelp':
    'Find an Opponent games between two signed-in players are rated. Games with friends are not.',
  'online.guest': 'Sign in to play rated games and get on the leaderboard.',
  'online.signIn': 'Sign In',
  'online.ratedMatch': 'Rated match',
  'online.ratingChange': 'Your rating: {before} → {after} ({change}).',
  'online.connecting': 'Connecting...',
  'online.inviteBody': 'Send this link to a friend. The game starts as soon as they open it.',
  'online.link': 'Invite link',
  'online.copy': 'Copy Link',
  'online.copied': 'Link copied.',
  'online.share': 'Share',
  'online.shareText': 'Play carrom with me',
  'online.waitingFriend': 'Waiting for your friend to join...',
  'online.searching': 'Looking for an opponent...',
  'online.joining': 'Joining the game...',
  'online.resuming': 'Rejoining your game...',
  'online.found': 'Opponent found!',
  'online.error':
    "{code, select, not-found {That game has ended, or the link isn't right.} elsewhere {This game is open in another tab or window.} outdated {The game has been updated. Refresh the page to play online.} full {That game already has two players.} busy {The game server is busy. Try again in a minute.} rate-limited {Too many tries. Wait a minute, then try again.} offline {Can't reach the game server. Check your connection and try again.} lost {The game ended while you were away.} other {Something went wrong. Try again.}}",
  'online.errorTitle': "Can't play online",
  'online.retry': 'Try Again',
  'online.reconnecting': 'Connection lost. Reconnecting...',
  'online.reconnected': 'Connected again.',
  'online.opponentAway':
    'Your opponent lost their connection. They have {seconds} seconds to come back.',
  'online.opponentBack': 'Your opponent is back.',
  'online.waitingReady': 'Waiting for your opponent...',
  'online.opponentReady': 'Your opponent is ready.',
  'online.overTitle': 'You win the match',
  'online.endedTitle': 'Game over',
  'online.over':
    "{reason, select, forfeit {Your opponent left the game.} abandoned {Your opponent lost their connection and didn't come back.} left {Your opponent has left, so there's no rematch.} other {This game closed after waiting too long.}}",

  // Accounts (online play)
  'account.title': 'Account',
  'account.loading': 'Loading...',
  'account.off': "This game server doesn't have accounts. You can still play online as a guest.",
  'account.intro':
    'Sign in with your email address to play rated games and get on the leaderboard. There is no password: we email you a code each time.',
  'account.introGoogle':
    'Sign in to play rated games and get on the leaderboard. There is no password: use your Google account, or we email you a code each time.',
  'account.email': 'Email address',
  'account.sendCode': 'Email Me a Code',
  'account.codeSent': 'We sent a 6-digit code to {email}. It works once, for 10 minutes.',
  'account.code': 'Code from the email',
  'account.verify': 'Sign In',
  'account.otherEmail': 'Use Another Email',
  'account.resend': 'Send a New Code',
  'account.privacy':
    'We keep your email address only to sign you in, and never show it to anyone. Your name on the leaderboard is made up for you. You can delete your account at any time, and one left unused for a long time is deleted, after an email to warn you.',
  'account.name': 'Name',
  'account.newName': 'New Name',
  'account.rating': 'Rating',
  'account.record': '{games, plural, one {# rated game} other {# rated games}}, {wins} won',
  'account.signedInAs': 'Signed in as {email}',
  'account.signedIn': 'Signed in as {name}.',
  'account.signOut': 'Sign Out',
  'account.signedOut': 'Signed out.',
  'account.download': 'Download My Data',
  'account.delete': 'Delete Account',
  'account.deleteQuestion':
    "Delete your account? Your name, rating and email address are deleted for good. This can't be undone.",
  'account.deleteYes': 'Delete for Good',
  'account.deleteNo': 'Keep My Account',
  'account.deleted': 'Your account has been deleted.',
  'account.renamed': 'Your name is now {name}.',
  'account.google': 'Continue with Google',
  'account.or': 'or',
  'account.googleDone': 'Signed in with Google.',
  'account.error':
    "{code, select, cancelled {Signing in with Google was cancelled.} google {Signing in with Google didn't work. Try again, or use an emailed code.} google-email {Your Google account's email address isn't verified, so it can't be used here. Use an emailed code instead.} email-account {There's already an account for this email address. Sign in with an emailed code instead.} wrong-code {That code isn't right. Check the email and try again.} expired {That code has run out. Send a new one.} too-many-tries {Too many wrong codes. Send a new one.} rate-limited {Too many tries. Wait a minute, then try again.} mail {We couldn't send the email just now. Try again in a minute.} bad-request {Check the email address and try again.} signed-out {You've been signed out. Sign in again.} offline {Can't reach the game server. Check your connection and try again.} other {Something went wrong. Try again.}}",

  // Leaderboard
  'leaderboard.title': 'Leaderboard',
  'leaderboard.caption': 'The top players by rating',
  'leaderboard.rank': 'Rank',
  'leaderboard.player': 'Player',
  'leaderboard.rating': 'Rating',
  'leaderboard.games': 'Games',
  'leaderboard.wins': 'Won',
  'leaderboard.you': 'You',
  'leaderboard.empty': 'No one has played {count} rated games yet. It could be you!',
  'leaderboard.mine': 'You are number {rank}, with a rating of {rating}.',
  'leaderboard.placing':
    'Play {count, plural, one {# more rated game} other {# more rated games}} to get on the leaderboard.',
  'leaderboard.guest': 'Sign in and play rated games to get on the leaderboard.',
} as const satisfies Record<string, string>;

export type MessageKey = keyof typeof en;
export type Catalogue = Readonly<Record<MessageKey, string>>;
