# Oppstart, databasebruk og AI-forbruk

## Endret

- «Min bedrift» starter med navn og nettsideimport. Bransje er valgfritt. Sammendrag og noen få valg vises først, detaljfeltene kan åpnes ved behov. Priser, vilkår og booking kan gjennomgås senere i egne moduler.
- Skanneren kan bruke én forespørsel til Cloudflare Workers AI til et kort bedriftsutkast. Maksimalt 28 000 kildetegn, 1 024 utdatatokens og 20 sekunder. Manglende nøkkel, feil, ugyldig JSON eller manglende kildebelegg gir vanlig skannerresultat. Originale tilbud og priser beholdes. Sammendraget må fortsatt vurderes av bedriften.
- Skanningen har et tidsbudsjett og maksimalt tre URL-forsøk per ønsket side. Råtekst sendes ikke tilbake som standard.
- Widgetoppslaget leste tidligere hele `businesses` og ett widgetdokument per gjennomgått bedrift. Det bruker nå en indeksert `collectionGroup`-spørring og henter den aktuelle bedriften. Eldre widgets bruker en indeksert spørring på `chatWidgetKey`. Planbegrensningen beholdes; bedriftens widgetliste leses fortsatt for planer med antallsgrense.
- Admin-chat bruker en sanntidslytter fremfor full listehenting hvert tredje sekund. Lytteren kobles fra når fanen er skjult. Oppgavelisten går fra 3 til 15 sekunder; brukere og anmeldelser fra 5 til 60 sekunder; invitasjoner fra 10 til 60 sekunder. Disse hentene hopper over skjulte faner.
- React-widgeten sjekker inaktiv support hvert 30. sekund, aktiv support hvert 3,5 sekund når chatten er åpen og hvert 15. sekund når den er lukket. Innbyggingsskriptet beholder 3 sekunder for åpen support og bruker 15 sekunder når chatten er lukket. Begge hopper over skjulte faner.
- Spamkontrollen samler flere tidsvinduer i to dokumenter fremfor fire ved vanlig chat. Dermed går normal kontroll fra fire lesinger og fire skrivinger til to av hver, før eventuelle transaksjonsforsøk. Sesjonsgrensen kan ikke nullstilles ved å bytte fingerprint. IP-grensen har også et absolutt tak etter godkjent CAPTCHA.
- En lokal, minnebegrenset IP-kontroll avviser gjentatte chatforsøk før databaseoppslag. Denne gjelder per serverinstans og erstatter ikke den delte databasekontrollen. Felles kontornett deler IP-grensene.
- Meldings- og sesjonsvalidering skjer før databasearbeid. Forespørsler over 32 KiB avvises. Historikk begrenses til 12 meldinger, 1 200 tegn per melding og 6 000 tegn totalt. AI-svar har maks 768 utdatatokens. Leverandørforsøk begrenses til to modeller med høyst ett nytt forsøk per modell og 25 sekunders tidsavbrudd per forsøk.

## Før utrulling

Publiser Firestore-indeksene fra `firestore.indexes.json`, og vent til gruppeindeksen for `chatWidgets.widgetKey` er klar **før appkoden rulles ut**. `firebase.json` peker på indeksfilen. Filen inneholder også TTL for `widgetRateLimits.expiresAt`; dette rydder utløpte kontrollposter. Ingen indeks eller app er publisert i denne endringen.

## Praktiske grenser og videre arbeid

Besparelsene over beskriver endrede kodebaner, ikke målt produksjonsforbruk. Mål Firestore-lesinger, skrivinger, modellkall og tokens etter utrulling for å fastslå faktisk effekt. Sanntidslytteren har fortsatt en førstegangslesing av samtalelisten, og oppgavelisten henter fremdeles hele lister. Store innbokser bør få paginering med separat lasting av eldre samtaler. AI-prompten inkluderer fortsatt den godkjente kunnskapsbasen; store dokumentmengder trenger egen gjenfinning. Historikkbegrensningen reduserer også hvor mye tidligere samtale som følger med til lagring og eventuell overføring til support.

Nettsideskanningen kjører ved import, ikke automatisk ved senere prisendringer. Skann på nytt når nettsiden endres. Et kildebelegg er en kontroll mot oppdiktede kilder og endrede tall, ikke en garanti for at et AI-sammendrag tolker alt riktig.

## Verifikasjon

TypeScript-kontroll og testene for widget, oppstart, nettsidekontekst og nye kostnadskontroller. Nye tester dekker store historikker, floodkontroll, samlete rategrenser, sesjonsrotasjon, CAPTCHA-tak, indeksert widgetoppslag og AI-fallback. Testene bruker simulerte database-/modellkall; de erstatter ikke produksjonsmålinger eller en integrasjonstest mot Firestore.
