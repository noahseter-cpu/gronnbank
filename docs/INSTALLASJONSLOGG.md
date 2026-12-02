# Oppsett og driftslogg for GrønnBank

## Dagens oppsett og kontroll

På `gb-support-01` åpner jeg `http://192.168.20.10`. pfSense slipper TCP 80 gjennom fra `192.168.10.10` til `192.168.20.10`. Nginx sender forespørselen videre til Express på Node.js via port 3000 lokalt på Ubuntu-serveren. Express lagrer sakene i PostgreSQL på samme server via en Unix-sokkel.

På `gb-admin-01` åpner jeg `http://192.168.20.10:8080/admin`. Admin-PC-en og webserveren snakker direkte på `gb-server`. Nginx slipper inn `192.168.20.20` på port 8080 og sender trafikken til port 3001 lokalt. Express krever admininnlogging. Jeg sjekket adapterne i VirtualBox, IP og gateway i Windows og aktive ruter i pfSense. Ubuntu svarte på `192.168.20.10`. Jeg kontrollerte standardruten `192.168.20.1` i Netplan. [IP-plan og nettverksregler](../drift/NETTVERK.md)

Fra support fikk jeg tidsavbrudd på adminadressen, og pfSense logget blokkeringen på OPT1. Den samme adressen åpnet passordskjermen fra admin-PC-en. Helsesjekken svarte OK fra begge PC-ene via hver sin port. [Begge VirtualBox-vinduene](bevis/nettverk/virtualbox-adminsperre-live.png)

I Finn sak viste den delte klientkontoen #005 som **Avsluttet**. Søk etter #006 ga ingen treff. Etter innlogging som admin kunne jeg åpne #006 som **Åpen**. [Sak #005 på support-PC-en](bevis/saksflyt/gb-support-01-demo-sak-005.png), [søket etter #006](bevis/saksflyt/gb-support-01-demo-sak-006-ingen-treff.png), [sak #006 på admin-PC-en](bevis/saksflyt/gb-admin-01-demo-sak-006-detaljer.png)

## Webserver og database

| Fil | Hva den gjør |
| --- | --- |
| `drift/install-app.sh` | Tar databasekopi, legger appen i `/opt/gronnbank`, tester Nginx og starter tjenestene. |
| `drift/gronnbank.service` | Lar systemd kjøre Node.js som Linux-brukeren `gronnbank` med lokal PostgreSQL. |
| `drift/nginx-gronnbank.conf` | Kobler port 80 til lokal port 3000 og port 8080 til lokal port 3001. Sjekker admin-PC-ens kilde-IP. |
| `app/server.js` | Tar imot HTTP i Express og sjekker innlogging og tilgang til saks-API-et. |
| `app/tickets.js` | Henter og lagrer sakene i PostgreSQL. |
| `app/migrate-sqlite.js` | Importerer de gamle SQLite-sakene til PostgreSQL ved behov. |

Jeg bygde nettsiden fra GitHub på vertsmaskinen med Node.js 24. Den bygde klienten og serverpakkene ble flyttet med en ISO-fil i VirtualBox. På `gb-app01` brukte jeg `drift/install-app.sh` til å ta databasekopi, legge appen i `/opt/gronnbank` og starte tjenestene. Jeg kontrollerte Nginx-konfigurasjonen og sjekket at appen fikk kontakt med PostgreSQL. [GrønnBank-repoet](https://github.com/noahseter-cpu/gronnbank)

Express kjører i Node.js som en systemd-tjeneste. Nginx sender nettlesertrafikken videre til appen. PostgreSQL står på samme server og tar imot forespørsler fra appen via en lokal Unix-sokkel. Før jeg flyttet saker fra SQLite til PostgreSQL tok jeg sikkerhetskopi. Etterpå sammenlignet jeg saksnumre, felt og historikk i de fem importerte sakene. [Kontroll av PostgreSQL-importen](bevis/server/gb-app01-postgresql.png)

Ved siste oppdatering la jeg appversjon `2c7b9fa` på Ubuntu. Forsiden fikk en statisk bakgrunn og færre animasjoner. Jeg testet innmelding, søk og saksbehandling i Edge. Helsesjekken svarte OK, og databasen hadde ni saker både før og etter oppdateringen. [Versjon, saksantall og helsesjekk](bevis/server/gb-app01-vg2.png)

## Feilsøking

Ved en omstart svarte Nginx først med **HTTP 502** mens Node.js startet. Under en senere utrulling så jeg den samme ventetiden som `curl: (7)` mot lokal port 3000. Da Node.js var klar, svarte helsesjekken OK. Ved installasjon og oppdatering starter skriptet GrønnBank, prøver de lokale helsesjekkene på 3000 og 3001 på nytt ved behov og starter Nginx når begge svarer. Deretter sjekker det port 80. [Oppstart og ny helsesjekk](bevis/server/gb-app01-oppstart-kontroll.png)

pfSense brukte fortsatt testnavnet `gb-pfsense-test` etter at VM-en fikk det endelige navnet. Jeg endret vertsnavnet til `gb-ruter-01` i pfSense og kontrollerte det i konsollen. [Testnavnet før endring](bevis/tidligere-oppsett/gb-ruter-01-pfsense-grensesnitt.png), [vertsnavnet etter endring](bevis/tidligere-oppsett/gb-ruter-01-vertsnavn-rettet.png)

| Svar i tilgangstesten | Hva det viste |
| --- | --- |
| Tidsavbrudd mot port 8080 fra support-PC-en | pfSense stopper trafikken før den når Nginx. [Logg fra OPT1](bevis/nettverk/gb-ruter-01-8080-logg.png) |
| HTTP 403 fra pfSense sin LAN-adresse `192.168.20.1` mot port 8080 | Forespørselen når Nginx. Kilde-IP-en må være `192.168.20.20`. [Svar fra Nginx](bevis/nettverk/gb-ruter-01-nginx-403.png) |
| HTTP 404 på `/admin` via port 80 | Klientporten svarer. Admin åpnes på port 8080 fra admin-PC-en. |

## Viktige endringer underveis

- **1. desember.** Jeg gikk over til pfSense, Nginx og SQLite. Fire saker ble med fra JSON. Jeg opprettet sak #005 fra support, satte den til Pågår fra admin og avsluttet den med et løsningsnotat. Jeg fant saken som Avsluttet etter omstart.
- **1. desember.** Jeg tok sikkerhetskopi og flyttet fem saker fra SQLite til PostgreSQL 16.15. Saksnumre, felt og historikk stemte etter importen. Sak #006 ble opprettet fra **Ny sak** på adminsiden og sto som Åpen etter omstart. GitHub-versjon `96a4a5d` ble deretter lagt på Ubuntu fra VirtualBox-ISO.
- **2. desember.** Jeg la ut det mørke Nortivo-designet i versjon `f9765b2`. Versjon `842f537` tok i bruk Express. I `fdc2c3a` ryddet jeg koden med Vibb som eksempel og kontrollerte saksflyten på nytt med fiktive saker.

## Skjermbilder etter tema

- **Nettverk.** Ruterens adaptere og ruter, Windows-adresser og blokkeringer. [pfSense-kontroll](bevis/nettverk/gb-ruter-01-nettkontroll.png), [nettverksmappa](bevis/nettverk/)
- **Server.** Oppstart, GitHub-versjon og databaseflytting. [De fem importerte sakene](bevis/server/gb-app01-postgresql.png), [servermappa](bevis/server/)
- **Saksflyt.** Brukerstøtte og saksbehandling i dagens design. [Sakene i testen](bevis/saksflyt/)
- **Tidligere oppsett.** Skjermbilder og testlogger fra de eldre VM-ene og utrullingene. [Arkiv](bevis/tidligere-oppsett/)
