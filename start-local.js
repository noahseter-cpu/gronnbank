const { execFile } = require('node:child_process');

const address = 'http://127.0.0.1:3000';
const adminAddress = 'http://127.0.0.1:3001/admin';

const { clientServer, adminServer, initializeDatabase } = require('./app/server');

for (const server of [clientServer, adminServer]) {
  server.on('error', (error) => {
    console.error('Kunne ikke starte GrønnBank:', error.message);
    clientServer.close();
    adminServer.close();
    process.exitCode = 1;
  });
}

async function start() {
  await initializeDatabase();
  adminServer.listen(3001, '127.0.0.1', () => {
    console.log('GrønnBank admin:', adminAddress);
  });

  clientServer.listen(3000, '127.0.0.1', () => {
    console.log('GrønnBank klient:', address);
    console.log('Vanlig bruker logger inn uten passord.');
    if (!process.env.GRONNBANK_ADMIN_PASSWORD) {
      console.log('Sett GRONNBANK_ADMIN_PASSWORD for å aktivere admin lokalt.');
    }

    if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], { windowsHide: true });
    }
  });
}

start().catch((error) => {
  console.error('Kunne ikke starte GrønnBank med PostgreSQL:', error.message);
  process.exitCode = 1;
});
