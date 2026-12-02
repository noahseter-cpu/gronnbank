# GrønnBank brukerstøtte

Start `gb-ruter-01` i VirtualBox hvis den er av. Start så `gb-app01` og klienten du vil bruke. Velg Windows-maskinen og trykk **Vis**.

| Maskin | Hva jeg åpner |
| --- | --- |
| `gb-support-01` | `http://192.168.20.10`. Jeg kan melde inn, finne og følge saker uten passord. |
| `gb-admin-01` | `http://192.168.20.10:8080/admin`. Jeg logger inn som admin for å opprette, endre eller avslutte saker. |

Begge Windows-maskinene bruker lokale kontoer uten passord. Adminpassordet i nettsiden hører til GrønnBank. Bruk oppdiktede saker i skolelaben.

Nginx sender forespørsler videre til Express, som kjører på Node.js på Ubuntu-serveren. Express håndterer innlogging og API-et for supportsakene. Appen lagrer saker og historikk i PostgreSQL-databasen `gronnbank` på samme maskin. Appen kobler seg til gjennom en lokal Unix-sokkel, og PostgreSQL kjenner igjen Linux-brukeren `gronnbank`.

## Lokal kopi på Windows

Åpne Windows-VM-ene for å bruke skolelaben. Hvis du skal utvikle på vertsmaskinen, trenger du Node.js 24 LTS og tilgang til en egen PostgreSQL-testdatabase. Sett tilkoblingen og et eget adminpassord i PowerShell før du starter. Bruk oppdiktede saker også i testbasen.

```powershell
$env:DATABASE_URL = Read-Host 'Tilkobling til testdatabasen'
$env:GRONNBANK_ADMIN_PASSWORD = Read-Host 'Velg testpassord til admin'
npm ci
npm run build
npm start
```

Klientsiden ligger på `http://127.0.0.1:3000`, og adminsiden ligger på `http://127.0.0.1:3001/admin`.

## Utvikling og installasjon

Kjør `npm ci` og bruk `npm run dev` for klientsiden eller `npm run dev:admin` for adminsiden. `npm run build` oppdaterer nettsiden i `app/public`.

| Fil | Hva jeg finner der |
| --- | --- |
| [`src/Support.jsx`](src/Support.jsx) | Skjemaet for ny sak og søk etter egne saker. |
| [`src/Dashboard.jsx`](src/Dashboard.jsx) | Oversikten der admin kan opprette, endre og avslutte saker. |
| [`app/server.js`](app/server.js) | Express tar imot forespørsler og sjekker hvem som har tilgang. |
| [`app/tickets.js`](app/tickets.js) | Koden som leser og lagrer saker i PostgreSQL. |

Når jeg sender inn en sak, starter koden i `Support.jsx`. Express tar imot saken i `server.js`, og `tickets.js` lagrer den i databasen. Så viser klientsiden saksnummeret.

Stjernebakgrunnen på klientsiden bruker bilder fra [Nortivo](https://nortivo.no/). Animasjonene følger innstillingen for redusert bevegelse. Lisensen til skrifttypen Inter ligger i [src/assets](src/assets/OFL-Inter.txt).

## Fra GitHub til Ubuntu

Jeg henter koden fra [GrønnBank på GitHub](https://github.com/noahseter-cpu/gronnbank). På en maskin med Node.js 24 LTS bygger jeg nettsiden fra prosjektmappa.

```bash
npm ci
npm run build
```

I skolelaben overfører jeg den bygde prosjektmappa med VirtualBox. På `gb-app01` kjører jeg installasjonsskriptet fra den utpakkede mappa. Skriptet setter opp Node.js-tjenesten `gronnbank`, Nginx og den lokale PostgreSQL-databasen. Ved oppdatering tar skriptet sikkerhetskopi av databasen. Det kan også importere gamle saker fra `/var/lib/gronnbank/support.db` én gang.

```bash
sudo bash drift/install-app.sh
```

Fra den ferdigbygde prosjektpakken kan jeg bruke `npm ci --omit=dev` i stedet for å bygge på nytt. På en ny Ubuntu-server må Node.js 24 LTS være tilgjengelig. Førstegangsinstallasjonen må også kunne hente Nginx, curl og PostgreSQL fra Ubuntu.

Jeg sjekker at appen og databasen svarer med `curl http://192.168.20.10/healthz`. Se [nettverksoppsettet](drift/NETTVERK.md).
