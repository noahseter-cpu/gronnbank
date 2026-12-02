import React, { useCallback, useEffect, useState } from 'react';
import { request } from './api.js';
import Dashboard from './Dashboard.jsx';
import Header from './Header.jsx';
import Login from './Login.jsx';
import Support from './Support.jsx';

const adminPage = ['/admin', '/admin/'].includes(window.location.pathname);
let pageRole = 'normal';
if (adminPage) {
  pageRole = 'admin';
}

function App() {
  const [user, setUser] = useState(undefined);
  const [loginMessage, setLoginMessage] = useState('');
  const [tickets, setTickets] = useState([]);
  const [loginAttempt, setLoginAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function checkSession() {
      try {
        let session;
        try {
          session = await request('/api/session', { signal });
        } catch (error) {
          if (error.status !== 401) throw error;
        }
        if (!adminPage && session?.role !== 'normal') {
          session = await request('/api/login', {
            method: 'POST', signal, data: { username: 'normal' },
          });
        }
        if (signal.aborted) return;
        if (session?.role === pageRole) {
          setUser(session);
        } else {
          setUser(null);
        }
      } catch (error) {
        if (signal.aborted) return;
        setLoginMessage('Kunne ikke koble til brukerstøtten. Prøv igjen.');
        setUser(null);
      }
    }
    checkSession();
    return () => controller.abort();
  }, [loginAttempt]);

  useEffect(() => {
    if (adminPage) document.title = 'Saksbehandling | GrønnBank';
  }, []);

  const endSession = useCallback((message = '') => {
    setLoginMessage(message);
    setUser(null);
    setTickets([]);
  }, []);

  function retryLogin() {
    setLoginMessage('');
    setUser(undefined);
    setLoginAttempt((previous) => previous + 1);
  }

  if (!adminPage && user?.role === 'normal') {
    return <Support onSessionEnded={endSession} />;
  }

  if (adminPage && user?.role === 'admin') {
    return (
      <Dashboard
        user={user}
        tickets={tickets}
        setTickets={setTickets}
        onSessionEnded={endSession}
      />
    );
  }

  let pageContent;
  if (user === undefined) {
    pageContent = <p className="status-loading" role="status">Laster brukerstøtte …</p>;
  } else if (adminPage) {
    pageContent = <Login initialMessage={loginMessage} onLogin={setUser} />;
  } else {
    pageContent = (
      <section className="support-reconnect" aria-labelledby="reconnect-title">
        <h1 id="reconnect-title">Åpne brukerstøtten på nytt</h1>
        {loginMessage && <p role="alert">{loginMessage}</p>}
        <button className="button button-primary" type="button" onClick={retryLogin}>Prøv igjen</button>
      </section>
    );
  }

  return (
    <>
      <Header client={!adminPage} />
      <main>{pageContent}</main>
    </>
  );
}

export default App;

/*
adminPage velger hvilken side som skal vises ut fra adressen i nettleseren.
user er undefined mens vi sjekker økten, null uten gyldig økt, eller brukeren fra serveren.
checkSession bruker rollen serveren sender. På klientsiden åpner den en vanlig økt uten passord.
endSession tømmer sakslista når økten er avsluttet.
*/
