# GrønnBank

Brukerstøttesystem for GrønnBank, laget til prøveeksamen på VG2. Ansatte kan melde inn og følge en sak. Support kan se, opprette, endre og avslutte saker.

Start `gb-ruter-01`, `gb-app01` og Windows-maskinene i VirtualBox.

- På `gb-support-01` åpner du `http://192.168.20.10` for å melde inn eller finne en sak.
- På `gb-admin-01` åpner du `http://192.168.20.10:8080/admin` og logger inn for å behandle saker.

Appen kjører på Ubuntu med Nginx, Express og PostgreSQL. [Nettverksoppsettet](drift/NETTVERK.md) viser hvordan maskinene er koblet sammen.

Bakgrunnsbildene er fra [Nortivo](https://nortivo.no/). [Inter-lisensen](src/assets/OFL-Inter.txt) ligger sammen med skrifttypen.

Se [dokumentasjonen og skissene](docs/).
