/* Gedeelde code voor host (laptop) en speler (gsm) */
'use strict';

const APP_VERSION = '0.9.0';

const I18N = {
  nl: {
    title: 'Quizavond',
    newGame: 'Nieuw spel starten',
    screenLang: 'Taal van het grote scherm',
    questionsInBank: '{n} vragen in de vragenbank',
    connecting: 'Verbinden…',
    scanToJoin: 'Scan om mee te doen',
    orGoTo: 'of surf naar',
    gameCode: 'Spelcode',
    players: 'Spelers',
    noPlayers: 'Nog niemand… scan de QR-code!',
    choosingTopics: 'kiest onderwerpen…',
    ready: 'klaar',
    offline: 'offline',
    perRound: 'Vragen per ronde',
    perPlayer: '{k} per speler',
    totalQ: '{n} vragen in totaal',
    secsPerQ: 'Seconden per vraag',
    start: 'Start de quiz',
    needPlayers: 'Minstens {n} speler(s) nodig',
    waitTopics: 'Wachten tot alle spelers klaar zijn',
    maxPlayers: 'Maximum 16 spelers',
    round: 'Ronde',
    of: 'van',
    question: 'Vraag',
    startRound: 'Start ronde',
    answered: '{a}/{b} geantwoord',
    otherQ: 'Andere vraag',
    stopTime: 'Stop de tijd',
    nextQ: 'Volgende vraag',
    toStandings: 'Naar de tussenstand',
    toFinal: 'Naar de eindstand',
    report: 'Vraag melden',
    reported: 'Gemeld ✓',
    standings: 'Tussenstand na ronde {n}',
    finalStandings: 'Eindstand',
    nextRound: 'Volgende ronde',
    points: 'punten',
    pt: 'pt',
    fastest: 'snelste',
    topicOf: 'onderwerp van {name}',
    noAnswer: 'geen antwoord',
    correctAnswer: 'Juiste antwoord',
    closest: 'dichtst bij',
    playAgain: 'Opnieuw spelen met dezelfde spelers',
    newPlayers: 'Nieuw spel (nieuwe spelers)',
    reportedCount: '{n} gemelde vragen',
    downloadReported: 'Download gemelde vragen',
    loadingImages: 'Foto’s laden…',
    rebusQ: 'Welk woord of begrip zoeken we?',
    whoAmI: 'Wie of wat ben ik?',
    guessHint: 'Vul een getal in op je gsm',
    trueTxt: 'Waar',
    falseTxt: 'Niet waar',
    kick: 'Verwijder',
    confirmKick: '{name} uit het spel verwijderen?',
    // speler
    yourName: 'Je naam',
    language: 'Taal',
    join: 'Doe mee',
    joining: 'Verbinden met het spel…',
    chooseTopics: 'Kies 5 onderwerpen',
    chosen: '{n}/5 gekozen',
    pick13: 'Kies 1 tot 3:',
    searchPh: 'Typ om te zoeken…',
    noQuestionsFor: 'Geen vragen over “{x}”',
    done: 'Klaar',
    editTopics: 'Onderwerpen aanpassen',
    waitHost: 'Wachten tot de quiz start…',
    yourTopics: 'Jouw onderwerpen',
    lookScreen: 'Kijk naar het grote scherm!',
    sent: 'Antwoord verstuurd ✓',
    send: 'Verstuur',
    tooLate: 'Te laat…',
    correct: 'Juist!',
    wrong: 'Fout',
    youScore: 'Je hebt {n} punten',
    place: 'Plaats {r} van {n}',
    disconnected: 'Verbinding verbroken — opnieuw verbinden…',
    gameBusy: 'Dit spel is al bezig.',
    gameFull: 'Dit spel zit vol (16 spelers).',
    kicked: 'Je werd uit het spel verwijderd.',
    hostGone: 'Spel niet gevonden. Scan de QR-code opnieuw.',
    nameTaken: 'Die naam is al gekozen.',
    yourAnswer: 'Jouw antwoord',
    thanks: 'Bedankt om mee te spelen! 🥂',
    rulesTitle: 'Spelregels',
    rules1: 'De quiz heeft 5 rondes: algemene kennis, fun facts, raadsels, foto’s en een gokronde.',
    rules2: 'De vraag staat op dit scherm. Op je gsm kies je je antwoord (foto’s zie je ook op je gsm).',
    rules2phone: 'De vraag staat op dit scherm én op je gsm. Kies je antwoord op je gsm.',
    rules3: 'Juist antwoord = 1 punt. Het snelste juiste antwoord krijgt 1 punt extra.',
    rules4: 'Gokronde: bij schatvragen krijgt wie het dichtst zit het punt. Bij “wie of wat ben ik” verschijnen 3 tips na elkaar.',
    rules5: 'Tijdens een ronde zie je niet of je juist was. Na elke ronde overlopen we de antwoorden.',
    rules6: 'Je jokervraag: één vraag over het onderwerp dat jij koos, gegarandeerd.',
    rules7: 'Na de tussenstand bevestig je op je gsm dat je klaar bent voor de volgende ronde.',
    readyCount: '{a}/{b} klaar',
    goAnyway: 'Toch verder gaan',
    nextQIn: 'Volgende vraag over',
    roundEnd: 'Einde van ronde {n}!', roundEndSub: 'Zo meteen overlopen we de antwoorden', reviewIn: 'Antwoorden over',
    roundStartsIn: 'Start over',
    review: 'Antwoorden ronde {n}',
    joker: 'Jokervraag',
    jokerOf: 'jokervraag van {name}',
    imReady: 'Ik ben klaar ✓',
    readyNext: 'Klaar voor ronde {n} ✓',
    waitOthers: 'Wachten op de anderen…',
    readRules: 'Lees de spelregels op het grote scherm.',
    reviewing: 'De antwoorden worden overlopen op het scherm.',
    chooseJoker: 'Kies je jokervraag',
    jokerExplain: 'Kies één van je onderwerpen en wat je daarin wilt. Je krijgt er gegarandeerd 1 vraag over.',
    noJoker: 'Geen joker',
    back: 'Terug',
    nextStep: 'Volgende',
    pause: 'Pauze',
    paused: 'Gepauzeerd',
    resume: 'Verder spelen',
    pausedPhone: 'Het spel is even gepauzeerd.',
    dropTitle: 'Verbinding verloren',
    dropText: '{names} is weggevallen.',
    waitFor: 'Wachten',
    waiting: 'Wachten tot de speler terug is…',
    continueWithout: 'Verder zonder {name}',
    rejoinHint: 'Terug in het spel: de pagina op de gsm herladen of de QR-code opnieuw scannen. De punten blijven behouden.',
    modeTitle: 'Spelmodus',
    gameQuiz: 'Quiz', gameQuizDesc: 'Vragen over van alles en nog wat.', gameBoard: 'Bordspelquiz', gameBoardDesc: 'Bordspel: antwoord juist en gooi je naar vakje 63.', gameBoardDrink: 'Bordspelquiz (drankeditie)', gameBoardDrinkDesc: 'Het bordspel, met drankopdrachten.', comingSoon: 'Binnenkort', next: 'Verder', back: 'Terug',
    modeAll: 'All Time Quiz',
    modeAllDesc: 'Vragen over van alles en nog wat.',
    modeYear: 'This Year Quiz {y}',
    modeYearDesc: 'Enkel vragen over het jaar {y}.',
    yearCount: '{n} vragen over {y}',
    noYearQ: 'Er zijn nog geen vragen over {y}. Vraag Claude om ze te maken.',
    fewYearQ: 'Nog maar weinig vragen over {y}: sommige onderwerpen kunnen leeg zijn.',
    checkUpdates: 'Controleer op nieuwe vragen',
    updated: 'Vragenbank bijgewerkt ✓',
    jokerQ: 'Jokervraag',
    chooseJokerTopic: 'Kies je jokeronderwerp',
    chooseJokerTopicExplain: 'Bij welk onderwerp wil je zelf kiezen waarover je een vraag krijgt?',
    chooseJokerChoice: 'Kies je jokervraag',
    jokerChoiceExplain: 'Je krijgt gegarandeerd 1 vraag hierover.',
    soundOn: 'Geluid aan',
    soundOff: 'Geluid uit',
    notInMode: 'geen vragen in deze modus',
    jokerSetting: 'Jokervraag',
    on: 'Aan',
    off: 'Uit',
    choosingJoker: 'kiest joker…',
    yourJoker: 'Jouw jokervraag',
    editJoker: 'Joker aanpassen',
    yearNoTopics: 'In deze modus komen alle onderwerpen van het jaar aan bod.',
    boardSquares: '63 vakjes', boardSettingsInfo: 'Geen instellingen nodig: de vragen staan altijd ook op de gsm. Juist = gooien, snelste juiste = 2 dobbelstenen. Wie eerst vakje 63 haalt, wint.',
    brules1: 'Iedereen beantwoordt dezelfde vraag. De vraag staat op het grote scherm én op je gsm.',
    brules1phone: 'Iedereen beantwoordt dezelfde vraag. De vraag staat op het grote scherm én op je gsm.',
    brules2: 'Juist? Dan mag je gooien met 1 dobbelsteen. De snelste juiste speler gooit met 2 dobbelstenen.',
    brules3: 'Fout of geen antwoord: deze beurt gooi je niet. Bij een schatvraag is wie het dichtst zit juist.',
    brules4: 'Er wordt één voor één gegooid, de snelste eerst. Je gooit met de knop op je gsm; na 15 seconden gooit het spel voor je.',
    brules5: '✈️ Vliegtuig (6, 39): je vliegt 10 vakjes vooruit. ✈️ Vliegtuig terug (33, 56): je vliegt achteruit. ➡️ 2 vakjes vooruit. ⬅️ 2 vakjes achteruit. 🎲 (31, 53): je mag nog eens gooien.',
    brules6: '🍺 Herberg (19): 1 beurt wachten. 🌀 Doolhof (42): terug naar 30. ⛓️ Gevangenis (52): 3 beurten wachten. 💀 Dood (58): terug naar de start.',
    brules7: 'Wie als eerste vakje 63 haalt of voorbijgaat, wint!',
    squareN: 'vakje {n}', bStart: 'Start',
    eff_plane: '✈️ Vliegtuig! Je vliegt vooruit naar vakje {n}.', eff_planeback: '✈️ Pech! Het vliegtuig brengt je terug naar vakje {n}.', eff_fwd: '➡️ {n} vakjes vooruit!', eff_back: '⬅️ {n} vakjes achteruit.',
    eff_again: '🎲 Nog eens gooien!', eff_inn: '🍺 Herberg: 1 beurt wachten.', eff_maze: '🌀 Doolhof: terug naar vakje {n}.', eff_prison: '⛓️ Gevangenis: 3 beurten wachten.',
    eff_death: '💀 Dood: terug naar de start!', effWin: '🏆 Gewonnen!',
    bSkip: '⏸ {why} — deze beurt niet gooien', bSkipMore: '⏸ {why} — deze beurt niet gooien (daarna nog {n})', place_inn: '🍺 Herberg', place_prison: '⛓️ Gevangenis',
    bDice1: '1 dobbelsteen', bDice2: '2 dobbelstenen ⚡', bWaitTurn: '✅ Juist — {n}e aan de beurt', bYourTurnShort: '👉 Aan de beurt', bAgainTurn: '🎲 Nog eens gooien',
    bAgainTitle: '{name} mag nog eens gooien!', bTurnOf: '{name} is aan de beurt', bRollFor: 'Gooi voor {name}', bNobody: 'Niemand juist — niemand gooit deze beurt.',
    bWrong: '❌ Fout — niet gooien', bNone: '⏱️ Geen antwoord — niet gooien',
    bRollOnPhone: 'Gooi met de knop op je gsm', bNextQ: 'Volgende vraag',
    boardWait: 'Bordspelquiz: iedereen speelt mee op hetzelfde bord. Geen onderwerpen kiezen.',
    bRollBtn: '🎲 Gooi!', bYourPos: 'Je staat op vakje {n}', bCorrectWas: 'Juiste antwoord: {a}', youSquare: 'Je eindigde op vakje {n}',
    bWaitOthers: 'Kijk naar het grote scherm…', bYourTurn: 'Jij bent aan de beurt!', bAgainPhone: 'Je mag nog eens gooien!',
    brules8: 'Kom je op een vakje waar al iemand staat? Dan gaat die speler 1 vakje terug. Staat daar ook iemand, dan schuift die ook 1 terug, enzovoort. Het vakje waarop je zo belandt, telt ook.',
    bPush: '💥 {a} duwt {b} 1 vakje terug!', bPushed: '💥 teruggeduwd naar vakje {n}', bExtraRoll: '🎲 mag nog eens gooien (weggeduwd)',
    waitPawns: 'Wachten tot iedereen een pion gekozen heeft…', choosePawn: 'Kies je pion', pawnColor: 'Kleur', pawnFig: 'Figuur', pawnOk: 'Deze pion!', editPawn: 'Pion wijzigen', choosingPawn: 'kiest een pion', pawnTaken: 'Die is al gekozen door iemand anders.', yourPawn: 'Jouw pion',
    bTurnNow: '{name} is aan het gooien…', bYouAreN: 'Jij bent als {n}e aan de beurt.', bWinnerIs: '{name} wint!',
    monthQ: 'In welke maand van {y}?',
    randomSetting: 'Willekeurige onderwerpen', yes: 'Ja', no: 'Nee',
    phoneQ: 'Vraag ook op de gsm tonen', phoneQDesc: 'Foto’s staan altijd ook op de gsm, zodat niemand voordeel heeft van dicht bij het scherm te zitten.',
    toPlayers: 'Naar de deelnemers', playersJoined: '{n} speler(s) binnen', settingsTitle: 'Instellingen', choose: 'Kies…', timerTitle: 'Tijd per vraag', confirmStop: 'Het spel stoppen en terug naar de deelnemers? De scores worden gewist.', chooseCount: 'Kies eerst het aantal vragen per ronde.',
    randomDesc: 'Iedere speler krijgt 5 willekeurige onderwerpen die niet te wijzigen zijn.',
    randomTopics: 'Je willekeurige onderwerpen', randomTopicsInfo: 'De host heeft willekeurige onderwerpen gekozen. Die liggen vast.',
    rules1year: 'De quiz heeft 4 rondes: algemene kennis, fun facts, raadsels en een gokronde.',
  },
  en: {
    title: 'Quiz Night',
    newGame: 'Start new game',
    screenLang: 'Big screen language',
    questionsInBank: '{n} questions in the question bank',
    connecting: 'Connecting…',
    scanToJoin: 'Scan to join',
    orGoTo: 'or go to',
    gameCode: 'Game code',
    players: 'Players',
    noPlayers: 'Nobody yet… scan the QR code!',
    choosingTopics: 'choosing topics…',
    ready: 'ready',
    offline: 'offline',
    perRound: 'Questions per round',
    perPlayer: '{k} per player',
    totalQ: '{n} questions in total',
    secsPerQ: 'Seconds per question',
    start: 'Start the quiz',
    needPlayers: 'At least {n} player(s) needed',
    waitTopics: 'Waiting for all players to be ready',
    maxPlayers: 'Maximum 16 players',
    round: 'Round',
    of: 'of',
    question: 'Question',
    startRound: 'Start round',
    answered: '{a}/{b} answered',
    otherQ: 'Other question',
    stopTime: 'Stop the clock',
    nextQ: 'Next question',
    toStandings: 'Show standings',
    toFinal: 'Show final standings',
    report: 'Report question',
    reported: 'Reported ✓',
    standings: 'Standings after round {n}',
    finalStandings: 'Final standings',
    nextRound: 'Next round',
    points: 'points',
    pt: 'pt',
    fastest: 'fastest',
    topicOf: '{name}’s topic',
    noAnswer: 'no answer',
    correctAnswer: 'Correct answer',
    closest: 'closest',
    playAgain: 'Play again with the same players',
    newPlayers: 'New game (new players)',
    reportedCount: '{n} reported questions',
    downloadReported: 'Download reported questions',
    loadingImages: 'Loading photos…',
    rebusQ: 'Which word or thing are we looking for?',
    whoAmI: 'Who or what am I?',
    guessHint: 'Enter a number on your phone',
    trueTxt: 'True',
    falseTxt: 'False',
    kick: 'Remove',
    confirmKick: 'Remove {name} from the game?',
    yourName: 'Your name',
    language: 'Language',
    join: 'Join',
    joining: 'Connecting to the game…',
    chooseTopics: 'Choose 5 topics',
    chosen: '{n}/5 chosen',
    pick13: 'Pick 1 to 3:',
    searchPh: 'Type to search…',
    noQuestionsFor: 'No questions about “{x}”',
    done: 'Done',
    editTopics: 'Change topics',
    waitHost: 'Waiting for the quiz to start…',
    yourTopics: 'Your topics',
    lookScreen: 'Look at the big screen!',
    sent: 'Answer sent ✓',
    send: 'Send',
    tooLate: 'Too late…',
    correct: 'Correct!',
    wrong: 'Wrong',
    youScore: 'You have {n} points',
    place: 'Place {r} of {n}',
    disconnected: 'Connection lost — reconnecting…',
    gameBusy: 'This game has already started.',
    gameFull: 'This game is full (16 players).',
    kicked: 'You were removed from the game.',
    hostGone: 'Game not found. Scan the QR code again.',
    nameTaken: 'That name is already taken.',
    yourAnswer: 'Your answer',
    thanks: 'Thanks for playing! 🥂',
    rulesTitle: 'Rules',
    rules1: 'The quiz has 5 rounds: general knowledge, fun facts, riddles, photos and a guessing round.',
    rules2: 'The question is shown on this screen. On your phone you pick your answer (photos are on your phone too).',
    rules2phone: 'The question is shown on this screen and on your phone. Pick your answer on your phone.',
    rules3: 'Correct answer = 1 point. The fastest correct answer gets 1 extra point.',
    rules4: 'Guessing round: for estimates the closest guess gets the point. For “who or what am I” 3 hints appear one after another.',
    rules5: 'During a round you won’t see whether you were right. After each round we go over the answers.',
    rules6: 'Your joker question: one question about the topic you chose, guaranteed.',
    rules7: 'After the standings, confirm on your phone that you are ready for the next round.',
    readyCount: '{a}/{b} ready',
    goAnyway: 'Continue anyway',
    nextQIn: 'Next question in',
    roundEnd: 'End of round {n}!', roundEndSub: 'In a moment we go over the answers', reviewIn: 'Answers in',
    roundStartsIn: 'Starts in',
    review: 'Answers round {n}',
    joker: 'Joker question',
    jokerOf: '{name}’s joker question',
    imReady: 'I’m ready ✓',
    readyNext: 'Ready for round {n} ✓',
    waitOthers: 'Waiting for the others…',
    readRules: 'Read the rules on the big screen.',
    reviewing: 'The answers are being reviewed on the screen.',
    chooseJoker: 'Choose your joker question',
    jokerExplain: 'Pick one of your topics and what you want in it. You are guaranteed 1 question about it.',
    noJoker: 'No joker',
    back: 'Back',
    nextStep: 'Next',
    pause: 'Pause',
    paused: 'Paused',
    resume: 'Resume',
    pausedPhone: 'The game is paused.',
    dropTitle: 'Connection lost',
    dropText: '{names} dropped out.',
    waitFor: 'Wait',
    waiting: 'Waiting for the player to return…',
    continueWithout: 'Continue without {name}',
    rejoinHint: 'To rejoin: reload the page on the phone or scan the QR code again. Points are kept.',
    modeTitle: 'Game mode',
    gameQuiz: 'Quiz', gameQuizDesc: 'Questions about anything and everything.', gameBoard: 'Board game quiz', gameBoardDesc: 'Board game: answer right and roll to square 63.', gameBoardDrink: 'Board game quiz (drinking edition)', gameBoardDrinkDesc: 'The board game, with drinking challenges.', comingSoon: 'Coming soon', next: 'Next', back: 'Back',
    modeAll: 'All Time Quiz',
    modeAllDesc: 'Questions about anything and everything.',
    modeYear: 'This Year Quiz {y}',
    modeYearDesc: 'Only questions about the year {y}.',
    yearCount: '{n} questions about {y}',
    noYearQ: 'There are no questions about {y} yet. Ask Claude to make them.',
    fewYearQ: 'Only a few questions about {y}: some topics may be empty.',
    checkUpdates: 'Check for new questions',
    updated: 'Question bank updated ✓',
    jokerQ: 'Joker question',
    chooseJokerTopic: 'Choose your joker topic',
    chooseJokerTopicExplain: 'For which topic do you want to pick what your question is about?',
    chooseJokerChoice: 'Choose your joker question',
    jokerChoiceExplain: 'You are guaranteed 1 question about this.',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    notInMode: 'no questions in this mode',
    jokerSetting: 'Joker question',
    on: 'On',
    off: 'Off',
    choosingJoker: 'choosing joker…',
    yourJoker: 'Your joker question',
    editJoker: 'Change joker',
    yearNoTopics: 'In this mode all topics of the year are covered.',
    boardSquares: '63 squares', boardSettingsInfo: 'No settings needed: questions are always shown on the phones too. Correct = roll, fastest correct = 2 dice. First to reach square 63 wins.',
    brules1: 'Everyone answers the same question. It is on the big screen and on your phone.',
    brules1phone: 'Everyone answers the same question. It is on the big screen and on your phone.',
    brules2: 'Correct? Then you roll 1 die. The fastest correct player rolls 2 dice.',
    brules3: 'Wrong or no answer: you don\'t roll this turn. For an estimate question, the closest guess counts as correct.',
    brules4: 'Players roll one by one, fastest first. Roll with the button on your phone; after 15 seconds the game rolls for you.',
    brules5: '✈️ Plane (6, 39): fly 10 squares forward. ✈️ Plane back (33, 56): fly backwards. ➡️ 2 squares forward. ⬅️ 2 squares back. 🎲 (31, 53): roll again.',
    brules6: '🍺 Inn (19): wait 1 turn. 🌀 Maze (42): back to 30. ⛓️ Prison (52): wait 3 turns. 💀 Death (58): back to start.',
    brules7: 'The first to reach or pass square 63 wins!',
    squareN: 'square {n}', bStart: 'Start',
    eff_plane: '✈️ Plane! You fly forward to square {n}.', eff_planeback: '✈️ Bad luck! The plane takes you back to square {n}.', eff_fwd: '➡️ {n} squares forward!', eff_back: '⬅️ {n} squares back.',
    eff_again: '🎲 Roll again!', eff_inn: '🍺 Inn: wait 1 turn.', eff_maze: '🌀 Maze: back to square {n}.', eff_prison: '⛓️ Prison: wait 3 turns.',
    eff_death: '💀 Death: back to the start!', effWin: '🏆 Winner!',
    bSkip: '⏸ {why} — no roll this turn', bSkipMore: '⏸ {why} — no roll this turn ({n} more after this)', place_inn: '🍺 Inn', place_prison: '⛓️ Prison',
    bDice1: '1 die', bDice2: '2 dice ⚡', bWaitTurn: '✅ Correct — turn {n}', bYourTurnShort: '👉 Rolling now', bAgainTurn: '🎲 Roll again',
    bAgainTitle: '{name} may roll again!', bTurnOf: 'It is {name}\'s turn', bRollFor: 'Roll for {name}', bNobody: 'Nobody was right — nobody rolls this turn.',
    bWrong: '❌ Wrong — no roll', bNone: '⏱️ No answer — no roll',
    bRollOnPhone: 'Roll with the button on your phone', bNextQ: 'Next question',
    boardWait: 'Board quiz: everyone plays on the same board. No topics to choose.',
    bRollBtn: '🎲 Roll!', bYourPos: 'You are on square {n}', bCorrectWas: 'Correct answer: {a}', youSquare: 'You finished on square {n}',
    bWaitOthers: 'Watch the big screen…', bYourTurn: 'It is your turn!', bAgainPhone: 'You may roll again!',
    brules8: 'Land on a square where someone is already standing? That player moves 1 square back. If someone stands there too, they move back 1 as well, and so on. The square you end up on counts too.',
    bPush: '💥 {a} pushes {b} 1 square back!', bPushed: '💥 pushed back to square {n}', bExtraRoll: '🎲 may roll again (pushed)',
    waitPawns: 'Waiting until everyone has chosen a pawn…', choosePawn: 'Choose your pawn', pawnColor: 'Colour', pawnFig: 'Figure', pawnOk: 'This pawn!', editPawn: 'Change pawn', choosingPawn: 'choosing a pawn', pawnTaken: 'Someone else already picked that.', yourPawn: 'Your pawn',
    bTurnNow: '{name} is rolling…', bYouAreN: 'You are number {n} to roll.', bWinnerIs: '{name} wins!',
    monthQ: 'In which month of {y}?',
    randomSetting: 'Random topics', yes: 'Yes', no: 'No',
    phoneQ: 'Also show the question on phones', phoneQDesc: 'Photos are always shown on phones too, so nobody benefits from sitting close to the screen.',
    toPlayers: 'To the players', playersJoined: '{n} player(s) joined', settingsTitle: 'Settings', choose: 'Choose…', timerTitle: 'Time per question', confirmStop: 'Stop the game and go back to the players? Scores will be cleared.', chooseCount: 'First choose the number of questions per round.',
    randomDesc: 'Every player gets 5 random topics that cannot be changed.',
    randomTopics: 'Your random topics', randomTopicsInfo: 'The host chose random topics. They are fixed.',
    rules1year: 'The quiz has 4 rounds: general knowledge, fun facts, riddles and a guessing round.',
  },
};

const ROUNDS = [
  { id: 'kennis', types: ['mc'], nl: 'Algemene kennis', en: 'General knowledge', icon: '🧠',
    rules: { nl: 'Meerkeuze: 4 antwoorden, 1 juist.', en: 'Multiple choice: 4 answers, 1 correct.' } },
  { id: 'fun', types: ['tf'], nl: 'Fun facts', en: 'Fun facts', icon: '🤓',
    rules: { nl: 'Waar of niet waar?', en: 'True or false?' } },
  { id: 'raadsel', types: ['rb'], nl: 'Raadselronde', en: 'Riddle round', icon: '🧩',
    rules: { nl: 'Welk woord of begrip zit verstopt in de emoji’s?', en: 'Which word or thing is hidden in the emojis?' } },
  { id: 'foto', types: ['ph'], nl: 'Fotoronde', en: 'Photo round', icon: '📸',
    rules: { nl: 'Kijk goed naar de foto op het grote scherm.', en: 'Look closely at the photo on the big screen.' } },
  { id: 'gok', types: ['gs', 'wb'], nl: 'Gokronde', en: 'Guessing round', icon: '🎯',
    rules: { nl: 'Schatten: wie het dichtst zit, wint. Wie/wat ben ik: hints worden steeds makkelijker.',
             en: 'Estimate: closest wins. Who/what am I: the hints get easier and easier.' } },
];

const MONTHS = {
  nl: ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
// This Year Quiz: de fotoronde wordt een maandronde
const MONTH_ROUND = { id: 'maand', types: ['mo'], nl: 'Maandronde', en: 'Month round', icon: '📅',
  rules: { nl: 'In welke maand gebeurde dit? Kies de juiste maand.', en: 'In which month did this happen? Pick the right month.' } };
const DEFAULT_ROUND_SECS = { kennis: 15, fun: 15, raadsel: 15, foto: 15, maand: 15, gok: 20 };
const SECS_OPTIONS = [10, 15, 20, 25, 30];
// This Year: voorlopig 4 rondes (geen foto-/maandronde); MONTH_ROUND blijft klaar voor later
function roundsFor(mode) { return mode === 'year' ? ROUNDS.filter((r) => r.id !== 'foto') : ROUNDS; }

// Kleuren en vormen voor de 4 antwoorden (zelfde op laptop en gsm)
const OPT_STYLE = [
  { cls: 'o0', shape: '▲' }, { cls: 'o1', shape: '◆' }, { cls: 'o2', shape: '●' }, { cls: 'o3', shape: '■' },
];

const MAX_PLAYERS = 16;
// pionnen voor de bordspelquiz: elke speler kiest een eigen kleur en figuur
const PAWN_COLORS = ['#ff5d6c', '#3d8bff', '#2ecc71', '#ffc93c', '#b06bff', '#ff8a3d', '#22d3ee', '#ff6fd8', '#a3e635', '#f4f4ff', '#c08457', '#14b8a6', '#6366f1', '#e11d48', '#94a3b8', '#fde68a'];
const PAWN_FIGS = ['🚗', '🎩', '🐶', '🚀', '👟', '🐱', '⛵', '🎸', '🦆', '🍕', '⚽', '👑', '🦄', '🐢', '🎈', '🚲'];
const MIN_PLAYERS = 1; // TODO: terug naar 2 na het testen
const COUNTDOWN_MS = 5000;
const REVIEW_MS = 13000;
const ROUND_END_MS = 10000;
const HEARTBEAT_MS = 3000;
const DROP_AFTER_MS = 12000;

/* Jaar voor de This Year Quiz: tot half januari telt het vorige jaar nog (oudejaarsavond loopt over middernacht) */
function quizYear(d) {
  d = d || new Date();
  return d.getMonth() === 0 && d.getDate() <= 15 ? d.getFullYear() - 1 : d.getFullYear();
}

/* Vragen kunnen bij meerdere onderwerpen horen (@also) */
function qTags(q) { return [[q.cat, q.choice || null]].concat(q.also || []); }
function qInCat(q, cat) { return qTags(q).some((t) => t[0] === cat); }
function qInChoice(q, cat, ch) { return qTags(q).some((t) => t[0] === cat && t[1] === ch); }

/* Geluidseffecten met Web Audio (geen bestanden nodig) */
const Sound = {
  on: storeGet('nyq_sound', true),
  ctx: null,
  _c() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; this.ctx = new C(); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(f, d, type, vol, when) {
    if (!this.on) return;
    const c = this._c(); if (!c) return;
    const t = c.currentTime + (when || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + d + 0.05);
  },
  tick() { this.tone(880, 0.09, 'square', 0.12); },
  go() { this.tone(523, 0.16, 'triangle', 0.3); this.tone(659, 0.16, 'triangle', 0.3, 0.13); this.tone(784, 0.35, 'triangle', 0.3, 0.26); },
  urgent() { this.tone(700, 0.06, 'square', 0.07); },
  end() { this.tone(392, 0.22, 'sawtooth', 0.12); this.tone(262, 0.4, 'sawtooth', 0.12, 0.18); },
  toggle() { this.on = !this.on; storeSet('nyq_sound', this.on); if (this.on) this.tick(); },
};
const TOPIC_COUNT = 5;
const MAX_CHOICES = 3;
const ID_PREFIX = 'nyquiz-';

function tr(lang, key, vars) {
  let s = (I18N[lang] && I18N[lang][key]) || I18N.nl[key] || key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

/** DOM-bouwer: el('div', {class:'x', onclick:fn}, 'tekst', kind) — tekst altijd als textContent */
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

function peerOptions() {
  // ?peer=host:port gebruikt een eigen PeerJS-server (om te testen); anders de gratis publieke server
  const p = new URLSearchParams(location.search).get('peer');
  const base = { debug: 1, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
  if (!p) return base;
  const [host, port] = p.split(':');
  return Object.assign(base, { host, port: Number(port || 9000), path: '/', secure: location.protocol === 'https:' && host !== 'localhost' && host !== '127.0.0.1' });
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}

function storeGet(k, def) {
  try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
}
function storeSet(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* privé-modus */ }
}

let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* niet ondersteund */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

function formatNum(n, lang) {
  return Number(n).toLocaleString(lang === 'nl' ? 'nl-BE' : 'en-GB', { maximumFractionDigits: 3 });
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
