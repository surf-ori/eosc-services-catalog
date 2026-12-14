# Plan: SURF EOSC Node-servicecatalogus

Doel: de SURF-servicecatalogus klaar voor registratie in de EOSC EU Node (afspraak met Paolo Manghi, **vrijdag 18 december 2026**), en een open, overzichtelijke catalogus voor onderzoekers waarin iedereen zijn eigen dienst kan aanmelden.

Werkwijze: klein en schoon (zie [Ponytail](https://github.com/DietrichGebert/ponytail)). Eerst hergebruiken wat er is: de officiële EEN-specificatie, de SPII-taxonomie, `spii-wheel.js`, het SURF design system en de opzet van de SPII 1B alignment tool. Elke kaart is los op te pakken. Een kaart heeft een eigen branch en PR, zodat er meerdere tegelijk kunnen lopen.

## Bord

| Te doen | Bezig | Klaar |
|---|---|---|
| 3 · Voorbereiding 18 december | 4 · Catalogus-UI | 1 · Datamodel en V7.2 |
| | 5 · Dienst aanmelden | 2 · `.well-known` en DCAT |
| 6 · Koppeling met SPII 1B en 3B | | |
| 7 · Legacy opruimen | | |
| Later · PID per dienst, SSO | | |

## Kaarten

### 1 · Datamodel en V7.2
- Eén JSON-bestand per dienst in `services/`: de EEN-servicebundel (`id`, `service`) plus een eigen blok `catalogue` met `eoscExchange`, `serviceModel` (IaaS, PaaS, SaaS), `provider`, `launchUrl` en, als je wilt afwijken van de crosswalk, `landscape`.
- De API gebruikt het officiële pydantic-model van de [EEN-specificatie v2.0.0](https://github.com/EOSC-Lot-1/eosc-service-catalogues-specs/tree/v2.0.0) (Appendix A en B van Guidelines V7.2). Het antwoord heeft de vorm `total`, `from`, `to`, `results`. Alleen diensten met `eoscExchange: true` worden getoond.
- `tools/bundle.py` bundelt de diensten voor de UI en voegt fasen en GORC-perspectief toe via de crosswalk uit de SPII 2A-taxonomie (EOSC-klasse `skos:broadMatch` naar MaLDReTH-fase).
- Voorbeelden: SURF Research Cloud, SURFfilesender, Research Drive, Netherlands Research Portal en Snellius.
- **Klaar als:** de tests slagen, de bundels valideren tegen het officiële model en er een PR is.

### 2 · `.well-known` en DCAT
- `/.well-known/eosc-federation/node` in ENE-formaat ([Zenodo 17357992](https://doi.org/10.5281/zenodo.17357992)) voor `eosc.nl`, met logo en de link naar de catalogus.
- Een experimentele DCAT-feed (MVP EOSC Core-spec), getest met de compliance-tool van de hackathon.
- **Klaar als:** het bestand valideert en de tool de feed leest. SURF moet het nog op eosc.nl hosten.

### 3 · Voorbereiding 18 december
- Een notitie voor Paolo: wat we registreren (servicecatalogus en `netherlands.openaire.eu`), wie welke rechten heeft in het Contributors Dashboard, het endpoint (`services.eosc.nl/api`) en de open vragen (research product catalogue, identifierschema's).

### 4 · Catalogus-UI
- Eén `index.html` zonder build, zoals de 1B tool: het SURF design system (met oat), `SPIIWheel` in SURF-kleuren, eerst de vragen "in welke fase zit je?" en "wat wil je doen of zoek je?", daaronder het wiel en kaarten met een `<dialog>`.
- Ordenen op fase en servicemodel. Filters op aanbieder en perspectief. Een eigen landingspagina per dienst, als vaste URL voor een PID. Een `?embed`-weergave.

### 5 · Dienst aanmelden
- Een tab "Voeg je tool toe": een formulier voor de bundel, de EOSC-categorie als standaard met suggesties uit de crosswalk, practices per fase, en import en export als JSON.
- Insturen via een GitHub-issue (template). Een GitHub Action valideert de dienst en maakt er een PR van. Een beheerder keurt die goed.

### 6 · Koppeling met SPII 1B en 3B
- Per dienst een knop naar de principles alignment (1B, `?report=`) en de interoperability check (3B).
- De catalogus zelf volgt de SPII 3A-richtlijnen als voorbeeldimplementatie, met de checks van 3B (`spii_check`, sinds 14 december 2026 in die repository; `tools/spii_report.py` maakt het eigen rapport) (zie `docs/spii-interoperability.md`).

### 7 · Legacy opruimen
- De scraper en het CKAN-profiel naar V7.2 brengen, of ze weghalen als ze niet meer nodig zijn.
- Synchronisatie van GitLab naar GitHub met een push mirror.

### Later
- PID-minting per dienst (provider nog kiezen: Handle/ePIC of DataCite).
- Inloggen via SURF SRAM of SURFconext.
