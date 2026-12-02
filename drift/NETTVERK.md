# Nettverk for GrønnBank

`gb-klient` er `192.168.10.0/24`. `gb-server` er `192.168.20.0/24`. `/24` tilsvarer nettverksmasken `255.255.255.0`.

| Maskin | VirtualBox-adapter og grensesnitt | IPv4 | Standardrute |
| --- | --- | --- | --- |
| `gb-ruter-01` (pfSense) | 1 · NAT · WAN (`em0`) | `10.0.2.15/24` via DHCP | `10.0.2.2` via DHCP |
| `gb-ruter-01` (pfSense) | 2 · Internt nett `gb-server` · LAN (`em1`) | `192.168.20.1/24` | |
| `gb-ruter-01` (pfSense) | 3 · Internt nett `gb-klient` · OPT1 (`em2`) | `192.168.10.1/24` | |
| `gb-support-01` (Windows) | 1 · Internt nett `gb-klient` | `192.168.10.10/24` | `192.168.10.1` |
| `gb-admin-01` (Windows) | 1 · Internt nett `gb-server` | `192.168.20.20/24` | `192.168.20.1` |
| `gb-app01` (Ubuntu) | 1 · Internt nett `gb-server` · `enp0s3` | `192.168.20.10/24` | `192.168.20.1` |

Hver klient og webserveren har ett nettverkskort. Admin-PC-en er også utviklerklienten. Bruk maskinnavnene i tabellen som vertsnavn i gjestene. Installasjonsskriptet forventer `gb-app01` på Ubuntu.

På Windows bruker jeg tabellverdiene i **Ethernet → Egenskaper → IPv4** og kontrollerer dem med `ipconfig /all`. På Ubuntu ligger driftsoppsettet i [Netplan-fila](nett/gb-app01.yaml). Nettverksfiler på serveren ligger i `/etc/netplan/`. Sjekk adresse og standardrute med `ip -br -4 address` og `ip -4 route`.

## Trafikk og tilgang

- pfSense tillater TCP 80 på OPT1 fra `192.168.10.10` til `192.168.20.10`. På samme grensesnitt blokkerer og logger den TCP 8080 fra hele klientnettet til webserveren.
- Admin-PC-en og webserveren snakker direkte på `gb-server`. [Nginx](nginx-gronnbank.conf) tillater `192.168.20.20` på port 8080, og Express krever admininnlogging.
- Nginx sender port 80 til `127.0.0.1:3000` og port 8080 til `127.0.0.1:3001`. Express kobler til PostgreSQL lokalt via `/var/run/postgresql`.

## Sjekk etter oppstart

| Fra | Adresse | Forventet resultat |
| --- | --- | --- |
| `gb-support-01` | `http://192.168.20.10` | Brukerstøtten åpner. |
| `gb-support-01` | `http://192.168.20.10:8080/admin` | Tidsavbrudd. Du finner blokkeringen på OPT1 i pfSense. |
| `gb-admin-01` | `http://192.168.20.10:8080/admin` | Innloggingen åpner. Etter innlogging kan admin åpne sak `#006`. |

På Ubuntu viser `systemctl status gronnbank nginx postgresql` status for tjenestene. `curl http://192.168.20.10/healthz` skal gi `{"status":"ok"}` når appen og databasen svarer. Se `INSTALLASJONSLOGG.md` for testresultater og skjermbilder.
