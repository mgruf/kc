// Personliga inställningar för KC-backend. Kopiera till Config.gs och fyll i.
// Config.gs checkas inte in (se .gitignore).

const CONFIG = {
  tz: 'Europe/Stockholm',
  planRegistry: 'DRIVE_ID', // portföljregistret för Produktionsplanen
  weather: { name: 'Stockholm', lat: 59.33, lon: 18.07 },
  // Kalendrar som läses. mode: 'jobb' eller 'privat'. write: kan ta emot nya händelser.
  calendars: [
    { id: 'din@epost.se', name: 'Jobb', mode: 'jobb', write: true },
    { id: 'PROJEKTKALENDER_ID@group.calendar.google.com', name: 'JF', mode: 'jobb', tag: '#JF4' },
    { id: 'IMPORTERAD_KALENDER_ID@import.calendar.google.com', name: 'iCloud', mode: 'privat' },
    { id: 'IMPORTERAD_KALENDER_ID@import.calendar.google.com', name: 'Familjen', mode: 'privat' },
  ],
  birthdayCalendar: 'addressbook#contacts@group.v.calendar.google.com',
  // Tasks-listor som räknas som privata (övriga = jobb). En uppgift med #privat i titeln blir också privat.
  privateTaskLists: ['Privat'],
  inboxTaskList: '📥 INBOX',          // dit snabbinmatade uppgifter hamnar (faller tillbaka på första listan)
  privateNoteFolders: ['@', 'hushåll', 'ekonomi', 'Resa', 'Bygg'], // mappnamn som innehåller något av dessa = privat
  // Projekt som KC känner till. tag = kanonisk tagg (samma som Drive-mappen PROJECTS/#…).
  // aliases = andra namn på samma projekt (t.ex. Notes-mappar) som slås ihop till taggen.
  projects: [
    { tag: '#JF4', name: 'Johan Falk S4', phase: 'Inspelning', mode: 'jobb',
      aliases: ['#JOHANFALK-S04', '#JF-S4'],
      driveFolder: 'DRIVE_ID',
      callsheetFolder: 'DRIVE_ID',
      sceneSheet: 'DRIVE_ID',
      crewList: 'DRIVE_ID' },
    { tag: '#JF5', name: 'Johan Falk S5', phase: 'Utveckling', mode: 'jobb',
      aliases: ['#JOHANFALK-S05', '#JF-S5'],
      driveFolder: 'DRIVE_ID',
      planSheet: 'DRIVE_ID' },
  ],
  waitingLists: /VÄNTAR|SVARA/i,   // Tasks-listor där man väntar på andra
  waitingDays: 7,                  // så länge innan en väntande uppgift utan datum börjar brinna
  notesFileName: 'KC_notes.json',
  queueFileName: 'KC_notequeue.json',
};
