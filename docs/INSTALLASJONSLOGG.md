# Installasjonslogg for GrønnBank

## Dagens oppsett og kontroll

På `gb-support-01` åpner jeg `http://192.168.20.10`. pfSense slipper TCP 80 gjennom fra `192.168.10.10` til `192.168.20.10`. Nginx sender forespørselen videre til Express på Node.js via port 3000 lokalt på Ubuntu-serveren. Express lagrer sakene i PostgreSQL på samme server via en Unix-sokkel.

På `gb-admin-01` åpner jeg `http://192.168.20.10:8080/admin`. Admin-PC-en og webserveren snakker direkte på `gb-server`. Nginx slipper inn `192.168.20.20` på port 8080 og sender trafikken til port 3001 lokalt. Express krever admininnlogging. Jeg sjekket adapterne i VirtualBox, IP og gateway i Windows og aktive ruter i pfSense. Ubuntu svarte på `192.168.20.10`. Jeg kontrollerte standardruten `192.168.20.1` i Netplan. [IP-plan og nettverksregler](../drift/NETTVERK.md)

Fra support fikk jeg tidsavbrudd på adminadressen, og pfSense logget blokkeringen på OPT1. Den samme adressen åpnet passordskjermen fra admin-PC-en. Helsesjekken svarte OK fra begge PC-ene via hver sin port. [Begge VirtualBox-vinduene](bevis/nettverk/virtualbox-adminsperre-live.png)

I Finn sak viste den delte klientkontoen #005 som **Avsluttet**. Søk etter #006 ga ingen treff. Etter innlogging som admin kunne jeg åpne #006 som **Åpen**. [Sak #005 på support-PC-en](bevis/saksflyt/gb-support-01-demo-sak-005.png), [søket etter #006](bevis/saksflyt/gb-support-01-demo-sak-006-ingen-treff.png), [sak #006 på admin-PC-en](bevis/saksflyt/gb-admin-01-demo-sak-006-detaljer.png)

## Serverfiler og kommandoer

| Fil | Hva den gjør |
| --- | --- |
| `drift/install-app.sh` | Tar databasekopi, legger appen i `/opt/gronnbank`, tester Nginx og starter tjenestene. |
| `drift/gronnbank.service` | Lar systemd kjøre Node.js som Linux-brukeren `gronnbank` med lokal PostgreSQL. |
| `drift/nginx-gronnbank.conf` | Kobler port 80 til lokal port 3000 og port 8080 til lokal port 3001. Sjekker admin-PC-ens kilde-IP. |
| `app/server.js` | Tar imot HTTP i Express og sjekker innlogging og tilgang til saks-API-et. |
| `app/tickets.js` | Henter og lagrer sakene i PostgreSQL. |
| `app/migrate-sqlite.js` | Importerer de gamle SQLite-sakene til PostgreSQL ved behov. |

Jeg hentet koden fra det private GrønnBank-repoet og bygde den på vertsmaskinen med Node.js 24. [GrønnBank på GitHub](https://github.com/noahseter-cpu/gronnbank)

```bash
npm ci
npm run build
```

Jeg overførte den bygde prosjektmappa med VirtualBox-ISO. På `gb-app01` kjører jeg installasjonen fra den utpakkede prosjektmappa og kontrollerer tjenestene etterpå. På en ny installasjon må Ubuntu kunne hente Nginx, curl og PostgreSQL hvis de mangler. Med den ferdigbygde klienten kan jeg bruke `npm ci --omit=dev` for å klargjøre serverpakkene.

```bash
sudo bash drift/install-app.sh
sudo nginx -t
systemctl status gronnbank nginx postgresql
curl -fsS http://192.168.20.10/healthz
```

På serveren kjører appversjon `2c7b9fa` med Express og PostgreSQL på Ubuntu. Jeg gjorde stjernebakgrunnen statisk og tok bort innlastingsanimasjonene. Jeg testet innmelding, søk og behandling i Edge. Helsesjekken svarte OK, og de lagrede sakene ble med videre. [Versjon, saksantall og helsesjekk](bevis/server/gb-app01-vg2.png)

## Feilsøking

Ved en omstart svarte Nginx først med **HTTP 502** mens Node.js startet. Under en senere utrulling så jeg den samme ventetiden som `curl: (7)` mot lokal port 3000. Da Node.js var klar, svarte helsesjekken OK. Ved installasjon og oppdatering starter skriptet GrønnBank, prøver de lokale helsesjekkene på 3000 og 3001 på nytt ved behov og starter Nginx når begge svarer. Deretter sjekker det port 80. [Oppstart og ny helsesjekk](bevis/server/gb-app01-oppstart-kontroll.png)

Hvis HTTP 502 fortsetter, sjekker jeg tjenesten og leser de siste logglinjene. De lokale kommandoene sjekker om begge Node-portene svarer fra selve Ubuntu-serveren.

```bash
systemctl status gronnbank
sudo journalctl -u gronnbank -n 30 --no-pager
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3001/healthz
```

pfSense brukte fortsatt testnavnet `gb-pfsense-test` etter at VM-en fikk det endelige navnet. Jeg endret vertsnavnet til `gb-ruter-01` i pfSense og kontrollerte det i konsollen. [Testnavnet før endring](bevis/tidligere-oppsett/gb-ruter-01-pfsense-grensesnitt.png), [vertsnavnet etter endring](bevis/tidligere-oppsett/gb-ruter-01-vertsnavn-rettet.png)

Jeg testet adminsiden i Edge med en bredde på 320 piksler. Innholdet målte 360 piksler før rettingen. Jeg flyttet toppkontrollene til en egen rad og satte statusfiltrene i to kolonner. Ved ny test passet innholdet innenfor 320 piksler, og siden virket også ved 390 og 1024 piksler. [Før rettingen](bevis/tidligere-oppsett/gb-admin-320-for-retting.png), [etter rettingen](bevis/tidligere-oppsett/gb-admin-320-etter-retting.png)

| Forventet svar i tilgangstesten | Hva det viser |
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
