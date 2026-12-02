#!/usr/bin/env bash
# Kjør på Ubuntu-webserveren gb-app01.
set -Eeuo pipefail
umask 077

drift="$(cd "$(dirname "$0")" && pwd)"
app="$drift/../app"
target=/opt/gronnbank
data=/var/lib/gronnbank
dependencies="$app/../node_modules"
manifest="$app/.."
unit=/etc/systemd/system/gronnbank.service
site=/etc/nginx/sites-available/gronnbank
enabled=/etc/nginx/sites-enabled/gronnbank
archive="$drift/../node-v24.19.0-linux-x64.tar.xz"

if [[ $EUID -ne 0 || $(hostname -s) != gb-app01 ]]; then
    echo 'Kjør sudo bash drift/install-app.sh på gb-app01.'
    exit 1
fi

if [[ ! -f "$app/migrate-sqlite.js" || ! -f "$app/public/index.html" ]]; then
    echo 'Pakk ut prosjektpakken, eller bygg React-appen med npm run build først.'
    exit 1
fi
if [[ ! -f "$dependencies/express/package.json" || ! -f "$dependencies/pg/package.json" ]]; then
    echo 'Kjør npm ci --omit=dev fra prosjektmappa for å installere Express og pg.'
    exit 1
fi

if ! ip -br -4 address | grep -q '192.168.20.10/24'; then
    echo 'Sett IP-adressen til 192.168.20.10/24 før du installerer appen.'
    exit 1
fi

if ! command -v nginx >/dev/null || ! command -v curl >/dev/null ||
    [[ $(dpkg-query -W -f='${Status}' postgresql 2>/dev/null) != 'install ok installed' ]]; then
    apt-get update
    apt-get install -y nginx curl postgresql
fi

if ! id gronnbank >/dev/null 2>&1; then
    useradd --system --shell /usr/sbin/nologin gronnbank
fi
systemctl enable --now postgresql
pg_isready -q -h /var/run/postgresql
if [[ $(runuser -u postgres -- psql -XAtqc "SELECT 1 FROM pg_roles WHERE rolname = 'gronnbank'") != 1 ]]; then
    runuser -u postgres -- createuser --no-superuser --no-createdb --no-createrole gronnbank
fi
if [[ $(runuser -u postgres -- psql -XAtqc "SELECT 1 FROM pg_database WHERE datname = 'gronnbank'") != 1 ]]; then
    runuser -u postgres -- createdb --owner=gronnbank gronnbank
fi

install -d -m 0700 /etc/gronnbank
if [[ ! -s /etc/gronnbank/admin.env ]]; then
    read -r -s -p 'Velg passord til admin i GrønnBank: ' admin_password
    printf '\n'
    if [[ ! $admin_password =~ ^[A-Za-z0-9_-]{4,64}$ ]]; then
        echo 'Bruk 4–64 bokstaver, tall, bindestrek eller understrek.'
        exit 1
    fi
    printf 'GRONNBANK_ADMIN_PASSWORD=%s\n' "$admin_password" > /etc/gronnbank/admin.env
fi

install -d -m 0755 "$target" "$target/bin"
backup="$(mktemp -d /var/backups/gronnbank.XXXXXX)"
program_files=(
    "$target/bin/node" "$target/server.js" "$target/tickets.js" "$target/migrate-sqlite.js"
    "$target/package.json" "$target/package-lock.json" "$unit" "$site" "$enabled"
)
for file in "${program_files[@]}"; do
    if [[ -e "$file" || -L "$file" ]]; then
        cp -a --parents "$file" "$backup"
    fi
done
if [[ -f "$archive" ]]; then
    tar -xJf "$archive" --strip-components=2 -C "$backup" node-v24.19.0-linux-x64/bin/node
else
    node_from_path="$(command -v node || true)"
    if [[ -z "$node_from_path" ]]; then
        echo 'Installer Node.js 24 LTS eller legg det offisielle Node-arkivet ved siden av app-mappa.'
        exit 1
    fi
    ln -s "$node_from_path" "$backup/node"
fi
"$backup/node" --check "$app/server.js"
"$backup/node" --check "$app/migrate-sqlite.js"
cp -r "$dependencies" "$backup/node_modules.next"
rm -f "$backup/node_modules.next/.package-lock.json"
chmod -R a+rX "$backup/node_modules.next"

old_nginx=no
old_app=no
if systemctl is-active --quiet nginx; then old_nginx=yes; fi
if systemctl is-active --quiet gronnbank; then old_app=yes; fi

rollback() {
    local status=$?
    trap - ERR
    set +e
    systemctl stop nginx gronnbank
    if [[ -e "$backup/public.previous" || -e "$backup/public-installed" ]]; then
        if [[ -d "$target/public" ]]; then mv "$target/public" "$backup/public.failed"; fi
        if [[ -d "$backup/public.previous" ]]; then mv "$backup/public.previous" "$target/public"; fi
    fi
    if [[ -e "$backup/node_modules.previous" || -e "$backup/node_modules-installed" ]]; then
        if [[ -d "$target/node_modules" ]]; then mv "$target/node_modules" "$backup/node_modules.failed"; fi
        if [[ -d "$backup/node_modules.previous" ]]; then mv "$backup/node_modules.previous" "$target/node_modules"; fi
    fi
    for file in "${program_files[@]}"; do
        rm -f "$file"
        if [[ -e "$backup$file" || -L "$backup$file" ]]; then cp -a "$backup$file" "$file"; fi
    done
    systemctl daemon-reload
    if [[ $old_app == yes ]]; then systemctl start gronnbank; fi
    if [[ $old_nginx == yes ]]; then systemctl start nginx; fi
    printf 'Installasjonen feilet. Første versjon ble hentet tilbake. Se %s.\n' "$backup"
    exit "$status"
}
trap rollback ERR

# Stopp appen før sikkerhetskopi og flytting av saker.
systemctl stop nginx
if [[ -f "$unit" ]]; then systemctl stop gronnbank; fi
for file in "$data/tickets.json" "$data/support.db" "$data/support.db-wal" "$data/support.db-shm"; do
    if [[ -f "$file" ]]; then cp -a "$file" "$backup"; fi
done
runuser -u postgres -- pg_dump -Fc gronnbank > "$backup/gronnbank.dump"
if [[ -d "$target/public" ]]; then mv "$target/public" "$backup/public.previous"; fi
touch "$backup/public-installed"
install -d -m 0755 "$target/public"
install -m 0755 "$backup/node" "$target/bin/node"
install -m 0644 "$app/server.js" "$app/tickets.js" "$app/migrate-sqlite.js" "$target/"
install -m 0644 "$manifest/package.json" "$manifest/package-lock.json" "$target/"
if [[ -d "$target/node_modules" ]]; then mv "$target/node_modules" "$backup/node_modules.previous"; fi
touch "$backup/node_modules-installed"
mv "$backup/node_modules.next" "$target/node_modules"
if [[ -f "$data/support.db" ]]; then
    runuser -u gronnbank -- env PGHOST=/var/run/postgresql PGUSER=gronnbank PGDATABASE=gronnbank \
        "$target/bin/node" "$target/migrate-sqlite.js" "$data/support.db"
fi
cp -r "$app/public/." "$target/public/"
chmod -R a+rX "$target/public"
install -m 0644 "$drift/gronnbank.service" "$unit"
install -m 0644 "$drift/nginx-gronnbank.conf" "$site"
ln -sfn "$site" "$enabled"
nginx -t

systemctl daemon-reload
systemctl start gronnbank
for url in http://127.0.0.1:3000/healthz http://127.0.0.1:3001/healthz; do
    curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 1 "$url"
    printf '\n'
done
systemctl start nginx
curl -fsS http://192.168.20.10/healthz
systemctl enable gronnbank nginx
trap - ERR

printf '\nKlient: http://192.168.20.10\nAdmin: http://192.168.20.10:8080/admin\nSikkerhetskopi: %s\n' "$backup"
