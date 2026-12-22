// GENERERET fra content/site.json. Ret indholdet i admin-panelet (/admin) eller i content/site.json,
// ikke her: filen bliver skrevet om ved hver gemning. Efter en hånd-rettelse: node tools/content.mjs && node tools/build.mjs
//
// SITE: kontakt, links og domæne (url). airbnb/trustpilot/formEndpoint tomme = skjult / forespørgsler åbner som e-mail.
// PRICES: '' = "Pris efter aftale". TESTIMONIALS: [citat, "Navn, by"], kun rigtige kunder.
// IDEAS: de seks ydelser i den rækkefølge, de vokser ud af hovedet. photos: ét hovedbillede [filnavn i assets/vaerker uden .webp, billedtekst].
// WORKS: Peters værker, vist i denne rækkefølge: { id, title, cat (en ydelses slug), place, year, text, photos: [filnavne i assets/vaerker] }.
// NEWS: nyheder, nyeste vises først: { id, title, date: 'YYYY-MM-DD', text, image, imageAlt }.

export const SITE = {
  "name": "Peter Skødt Knudsen",
  "monogram": "PSK",
  "roles": [
    "Billedhugger",
    "Kunstner",
    "Naturskaber"
  ],
  "tagline": "Forbinder mennesker med naturen — på alle tænkelige måder.",
  "instagram": "https://www.instagram.com/peterskdt_nature/",
  "instagramHandle": "@peterskdt_nature",
  "email": "peter_skoedt_knudsen@yahoo.dk",
  "phone": "+45 29 43 19 04",
  "cvr": "33983581",
  "address": "Mejlsvej 79, 6800 Varde",
  "airbnb": "",
  "trustpilot": "",
  "year": 2026,
  "url": "https://h1ghlydev.github.io/peterskdt-preview/",
  "formEndpoint": "",
  "hostingProvider": "",
  "formProvider": "",
  "emailProvider": "Yahoo (Yahoo Mail)",
  "privacyUpdated": "2026-12-22"
};

export const PRICES = {
  "konsulent": "",
  "badesoe": "",
  "genbrugstrae": "",
  "stenportal": "",
  "vild-have": "",
  "traeterrasse": "",
  "vaegmalerier": ""
};

export const TESTIMONIALS = [];

export const IDEAS = [
  {
    "slug": "badesoe",
    "title": "Badesø",
    "label": "Badesø",
    "kicker": "Badevand renset af planter",
    "short": "En naturlig badesø uden klor, som I selv er med til at bygge.",
    "lead": "En badesø, hvor planterne holder vandet klart, og hvor frøer, guldsmede og mennesker deler vandet. Vi graver, former og planter den sammen.",
    "body": [
      "En naturlig badesø renser sig selv: Vandet løber gennem en plantezone, hvor rødder og mikroliv holder det klart uden klor. Søen formes efter haven og terrænet, med en lavvandet kant til planterne og en dyb del til at svømme i.",
      "I er med hele vejen, fra den første udgravning til de sidste planter i kanten. Peter leder arbejdet og viser, hvordan det gøres, så I bagefter ved, hvordan søen lever, og kan passe den selv. Det første dyk smager ekstra godt, når man selv har været med til at bygge søen."
    ],
    "facts": [
      [
        "Materialer",
        "Gummidug, sten, sand, træ og vandplanter, uv-lys og filtrering"
      ],
      [
        "I er med til",
        "Udgravning, kanter, bro og plantning"
      ],
      [
        "Til",
        "Private haver, institutioner og fællesskaber"
      ]
    ],
    "photos": [
      [
        "badesoe-1",
        "Badesø med bro og shelter"
      ]
    ]
  },
  {
    "slug": "genbrugstrae",
    "title": "Skulpturer af genbrugstræ",
    "label": "Genbrugstræ",
    "kicker": "Nyt liv til gammelt træ",
    "short": "Skulpturer af planker, bjælker og drivtømmer med en historie, bygget af træ, I selv kan være med til at samle.",
    "lead": "Gamle planker, bjælker fra nedrevne huse og drivtræ fra stranden. Det, andre kasserer, bliver til skulpturer med sjæl, gerne af træ fra jeres eget sted.",
    "body": [
      "Hvert stykke genbrugstræ har en historie: maling fra en gammel lade, spor efter søm, slid fra mange års brug. Skulpturen bygges, så historien kan ses, og så materialerne får et nyt og langt liv.",
      "Det er et oplagt fællesprojekt. Familien, klassen eller kollegerne samler træ og bygger med, mens Peter viser, hvordan delene skæres, samles og bliver til en helhed. Bagefter står der et værk, som alle kan pege på og sige: Den del satte jeg på."
    ],
    "facts": [
      [
        "Materialer",
        "Genbrugstræ, drivtræ og gamle bjælker"
      ],
      [
        "Format",
        "Fra havefigurer til store fællesskulpturer"
      ],
      [
        "I er med til",
        "At samle træet, skære, bygge og samle"
      ]
    ],
    "photos": [
      [
        "genbrugstrae-1",
        "Præstekrave af genbrugstræ"
      ]
    ]
  },
  {
    "slug": "stenportal",
    "title": "Stenportal",
    "label": "Stenportal",
    "kicker": "En port, man går igennem",
    "short": "Portaler og buer af natursten, mursten og klippeblokke, der markerer en indgang.",
    "lead": "En stenportal markerer en overgang: fra vej til have, fra sti til skov, fra hverdag til noget andet. Den er muret af sten, der er valgt, så de passer sammen, og den står i generationer.",
    "body": [
      "Portalen vådmures med mørtel eller cementlim: Stenene vælges, vendes og lægges, så de passer sammen. Buen slås over en midlertidig form, og når slutstenen sættes i toppen, bærer buen sig selv. Det er gammelt håndværk, og det er en stor oplevelse at være med til.",
      "I lærer at læse stenene og bygge med dem. Mange vælger at samle sten fra stedet eller lade hver deltager sætte sin egen sten, så portalen bliver et fælles minde om, hvem der byggede den."
    ],
    "facts": [
      [
        "Materialer",
        "Natursten, kampesten og lokale sten"
      ],
      [
        "Teknik",
        "Vådmuring med mørtel eller cementlim"
      ],
      [
        "Til",
        "Haver, stier, skoler og parker"
      ]
    ],
    "photos": [
      [
        "stenportal-1",
        "Stenportal over stien"
      ]
    ]
  },
  {
    "slug": "vild-have",
    "title": "Vild have, blomster og insekter",
    "label": "Vild have",
    "kicker": "Liv frem for plæne",
    "short": "Haver fulde af blomster, insekter og fugle i stedet for plæne.",
    "lead": "En vild have er et hjem for bier, sommerfugle, fugle og frøer, og et sted, hvor man har lyst til at være. Vi sår, planter og bygger insekthoteller sammen.",
    "body": [
      "I stedet for plæne kommer blomstereng, buske, kvashegn og små vandhuller, der giver føde og ly hele året. Haven planlægges, så der blomstrer noget fra tidligt forår til sen efterår, og så den bliver smukkere og rigere år for år.",
      "Hele familien eller hele skolen kan være med: så, plante, bygge insekthoteller og lære, hvem der flytter ind. Det giver en anden glæde ved haven, når man selv har været med til at skabe den og kan følge livet, der kommer."
    ],
    "facts": [
      [
        "Indhold",
        "Blomstereng, buske, vandhuller og insekthoteller"
      ],
      [
        "Pleje",
        "Lidt arbejde, meget liv"
      ],
      [
        "Til",
        "Private haver, skoler og boligforeninger"
      ]
    ],
    "photos": [
      [
        "vild-have-1",
        "Vild have om søen"
      ]
    ]
  },
  {
    "slug": "traeterrasse",
    "title": "Træterrasser, også i trætoppen",
    "label": "Træterrasser",
    "kicker": "Terrasser på jorden og i trætoppen",
    "short": "Træterrasser og platforme ved huset, ved søen eller oppe i et træ.",
    "lead": "En terrasse kan ligge ved huset, ved søen eller oppe i et gammelt træ. Den bygges i solidt træ og formes efter stedet og træet, der bærer den.",
    "body": [
      "Hver terrasse tegnes til stedet: lyset, udsigten og de træer, der står der. I trætoppen bygges platformen, så træet kan vokse og bevæge sig, med trapper og rækværk, der gør det trygt at være deroppe.",
      "Byg med. Peter leder arbejdet og lærer fra sig, så I får styr på opmåling, samlinger og konstruktion. Når I står på den færdige terrasse, er det jeres egen, og I ved præcis, hvordan den er bygget."
    ],
    "facts": [
      [
        "Materialer",
        "Lærk, eg, termofyr og genbrugstræ"
      ],
      [
        "Format",
        "Fra trædæk til platforme i trætoppen"
      ],
      [
        "I er med til",
        "Opmåling, konstruktion og dæk"
      ]
    ],
    "photos": [
      [
        "traeterrasse-1",
        "Terrasse i trin"
      ]
    ]
  },
  {
    "slug": "vaegmalerier",
    "title": "Vægmalerier",
    "label": "Vægmalerier",
    "kicker": "Store billeder, malet sammen",
    "short": "Vægmalerier med natur og liv, malet sammen med jer.",
    "lead": "Et vægmaleri kan forvandle en grå mur til et sted, man husker. Motivet udvikles sammen med jer, og alle kan være med til at male.",
    "body": [
      "Det begynder med en samtale og en skitse: Hvad skal væggen fortælle? Ofte er det naturen omkring stedet, dyrene, der lever der, eller en historie, som betyder noget for dem, der bruger det.",
      "Peter tegner motivet op på væggen, og så maler vi sammen, store og små. Det er en dejlig måde at skabe ejerskab på i en skole, en institution eller en virksomhed. Hver gang man går forbi, kan man se sit eget strøg."
    ],
    "facts": [
      [
        "Underlag",
        "Mure, gavle, plankeværk og indervægge"
      ],
      [
        "Motiver",
        "Natur, dyr og lokale historier"
      ],
      [
        "Til",
        "Skoler, institutioner, virksomheder og private"
      ]
    ],
    "photos": [
      [
        "vaegmalerier-1",
        "Kronhjorten bliver til"
      ]
    ]
  }
];

export const WORKS = [
  {
    "id": "genbrugstrae-1",
    "title": "Præstekrave af genbrugstræ",
    "cat": "genbrugstrae",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "genbrugstrae-1"
    ]
  },
  {
    "id": "badesoe-1",
    "title": "Badesø med bro og shelter",
    "cat": "badesoe",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "badesoe-1"
    ]
  },
  {
    "id": "traeterrasse-2",
    "title": "Bænk og bålplads ved søen",
    "cat": "traeterrasse",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "traeterrasse-2"
    ]
  },
  {
    "id": "stenportal-1",
    "title": "Stenportal over stien",
    "cat": "stenportal",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "stenportal-1"
    ]
  },
  {
    "id": "vaegmalerier-1",
    "title": "Kronhjorten bliver til",
    "cat": "vaegmalerier",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "vaegmalerier-1"
    ]
  },
  {
    "id": "vild-have-1",
    "title": "Vild have om søen",
    "cat": "vild-have",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "vild-have-1"
    ]
  },
  {
    "id": "traeterrasse-1",
    "title": "Terrasse i trin",
    "cat": "traeterrasse",
    "place": "",
    "year": "",
    "text": "",
    "photos": [
      "traeterrasse-1"
    ]
  }
];

export const PROCESS = [
  [
    "Snak",
    "Du fortæller om dit sted og din idé, i formularen eller over telefonen."
  ],
  [
    "Besøg og skitse",
    "Peter ser stedet og kommer med et forslag med skitser, materialer og pris."
  ],
  [
    "Vi bygger sammen",
    "I er med, så meget I har lyst til. Peter leder arbejdet og lærer fra sig, så I får både håndværket og ejerskabet med."
  ],
  [
    "Aflevering",
    "I står med et værk, I selv har været med til at skabe, og en enkel guide til, hvordan det passes."
  ]
];

export const PLANNER = {
  "audiences": [
    "Privat",
    "Virksomhed",
    "Boligforening",
    "Kommune eller institution"
  ],
  "budgets": [
    "Under 50.000 kr.",
    "50.000–150.000 kr.",
    "150.000–400.000 kr.",
    "Over 400.000 kr.",
    "Ved ikke endnu"
  ],
  "timings": [
    "Hurtigst muligt",
    "Inden for et halvt år",
    "Næste år",
    "Jeg er bare nysgerrig"
  ]
};

export const FAQ = [
  [
    "Kan vi selv være med til at bygge?",
    "Ja, det er en stor del af idéen. Familie, kolleger eller elever kan være med til at grave, bygge, plante og male. Peter leder arbejdet og viser, hvordan man gør, så I lærer håndværket og bagefter kan passe værket selv."
  ],
  [
    "Hvad koster det?",
    "Det afhænger helt af projektet. Et vægmaleri og en stor badesø er to vidt forskellige ting. Efter en første snak og gerne et besøg på stedet får du et konkret tilbud, så du kender prisen, før arbejdet går i gang."
  ],
  [
    "Skal jeg have en færdig idé?",
    "Nej. Mange projekter starter med et sted og en fornemmelse. Det er en stor del af arbejdet at finde idéen sammen med dig."
  ],
  [
    "Hvor lang tid tager et projekt?",
    "Fra få uger til flere måneder, alt efter størrelse, materialer og årstid. Du får en tidsplan sammen med tilbuddet."
  ],
  [
    "Skal vi have tilladelse fra kommunen?",
    "Nogle gange. En sø, en større terrasse eller en platform i et træ kan kræve tilladelse, især på landet, tæt på naboskel eller i nærheden af beskyttet natur. Vi finder ud af det, før vi går i gang, og kommunen svarer gerne på spørgsmål på forhånd."
  ],
  [
    "Kræver en badesø meget vedligeholdelse?",
    "Mindre end de fleste tror. Planterne gør det meste af arbejdet, og vandet holdes klart uden klor. Du får en enkel plan for den årlige pleje."
  ],
  [
    "Arbejder du også for virksomheder og kommuner?",
    "Ja. Vægmalerier, fællesskulpturer, stenportaler og vilde haver til virksomheder, skoler, boligforeninger og kommuner er en vigtig del af arbejdet, gerne som et projekt, alle kan være med i."
  ],
  [
    "Kan jeg se nogle af værkerne i virkeligheden?",
    "Skriv eller ring, så finder vi ud af, hvor du kan se et værk, eller hvordan du kan besøge værkstedet."
  ]
];

export const NEWS = [];
