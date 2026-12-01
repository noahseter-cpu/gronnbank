# Nettverk for GrønnBank

| VirtualBox-maskin | System | Internt nett og IPv4 |
| --- | --- | --- |
| `gb-ruter-01` | pfSense CE | LAN på `gb-server` med `192.168.20.1/24`. OPT1 på `gb-klient` med `192.168.10.1/24`. WAN bruker NAT og DHCP. |
| `gb-support-01` | Windows 11 Pro | `gb-klient` med `192.168.10.10/24` og gateway `192.168.10.1`. |
| `gb-admin-01` | Windows 11 Pro | `gb-server` med `192.168.20.20/24` og gateway `192.168.20.1`. Dette er også utviklerklienten. |
| `gb-app01` | Ubuntu Server | `gb-server` med `192.168.20.10/24` og gateway `192.168.20.1`. |

## Reglene

I pfSense tillater jeg TCP fra supportklienten til webserveren på port 80. En egen regel på OPT1 stopper og logger forsøk på port 8080. Det gjør det lett å finne forsøket fra klient-PC-en i brannmurloggen.

Admin-PC-en og webserveren er på samme nett. Trafikken mellom dem går direkte. På port 8080 sjekker Nginx derfor at forespørselen kommer fra `192.168.20.20`. Appen sjekker også innlogging og adminrolle. De to Node-portene, 3000 og 3001, lytter lokalt på webserveren.

På begge Windows-maskinene åpner jeg `ncpa.cpl`, går til **Ethernet → Egenskaper → Internet Protocol Version 4 (TCP/IPv4)** og velger **Bruk følgende IP-adresse**. Jeg bruker adressen og gatewayen fra tabellen, med nettverksmaske `255.255.255.0`. Så kjører jeg `ipconfig` for å kontrollere verdiene.

PostgreSQL kjører på webserveren. Appen kobler til lokalt via `/var/run/postgresql`.

## Slik tester jeg tilgangen

1. På `gb-support-01` åpner jeg `http://192.168.20.10`. Der kan jeg melde inn og finne saker. Jeg prøver også `http://192.168.20.10:8080/admin` og sjekker blokkeringen i pfSense.
2. På `gb-admin-01` åpner jeg `http://192.168.20.10:8080/admin`. Jeg logger inn og åpner den samme saken.
3. På webserveren kjører jeg `systemctl status gronnbank nginx postgresql` og `curl http://192.168.20.10/healthz`.

Resultater og skjermbilder ligger i installasjonsloggen som følger innleveringen.
