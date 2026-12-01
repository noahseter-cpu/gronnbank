import React, { useEffect, useRef, useState } from 'react';
import { request } from './api.js';

function Login({ onLogin, initialMessage }) {
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const title = useRef(null);

  useEffect(() => {
    title.current.focus();
  }, []);

  async function loginAdmin(event) {
    event.preventDefault();
    if (busy) return;
    const password = new FormData(event.currentTarget).get('password');
    setMessage('');
    setBusy(true);
    try {
      const session = await request('/api/login', { method: 'POST', data: { username: 'admin', password } });
      if (session.role === 'admin') onLogin(session);
      else setMessage('Admininnloggingen ble avvist.');
    } catch (error) {
      setMessage(error.status ? error.message : 'Kunne ikke koble til brukerstøtte. Prøv igjen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="login-wrap" aria-labelledby="login-title">
      <div className="login-card">
        <h1 id="login-title" tabIndex={-1} ref={title}>Saksbehandling</h1>
        <p>Bruk adminpassordet for å åpne saksoversikten.</p>
        {message && <p className="message error" role="alert">{message}</p>}
        <form onSubmit={loginAdmin}>
          <label htmlFor="password">Passord</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required disabled={busy} />
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Logger inn …' : 'Logg inn som admin'}
          </button>
        </form>
      </div>
    </section>
  );
}

export default Login;

/*
loginAdmin sender passordet til serveren og åpner saksoversikten når serveren bekrefter adminrollen.
*/
