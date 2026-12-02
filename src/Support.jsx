import React, { useEffect, useRef, useState } from 'react';
import { request } from './api.js';
import { formatDate, ticketReference } from './ticketFormat.js';
import { ticketStatuses } from './ticketStatuses.js';
import Header from './Header.jsx';
import TicketDialog from './TicketDialog.jsx';

function Support({ onSessionEnded }) {
  const [view, setView] = useState('new');
  const [tickets, setTickets] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const findHeading = useRef(null);

  useEffect(() => {
    if (view !== 'find') return;

    const controller = new AbortController();
    async function loadTickets() {
      try {
        const records = await request('/api/tickets', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setTickets(records);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          onSessionEnded('Økten er utløpt. Åpne brukerstøtten på nytt.');
        } else {
          setLoadError('Kunne ikke hente sakene dine. Prøv igjen.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadTickets();
    return () => controller.abort();
  }, [view, loadAttempt, onSessionEnded]);

  useEffect(() => {
    if (notice && view === 'find') findHeading.current?.focus();
  }, [notice, view]);

  function showNewTicket() {
    setNotice('');
    setFormError('');
    setView('new');
  }

  function showTickets() {
    setLoadError('');
    setLoading(true);
    setView('find');
    setLoadAttempt((previous) => previous + 1);
  }

  function openTicket(ticket) {
    setSelectedTicket(ticket);
  }

  function dismissTicket() {
    setSelectedTicket(null);
  }

  async function submitTicket(event) {
    event.preventDefault();
    if (sending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSending(true);
    setFormError('');
    try {
      const ticket = await request('/api/tickets', { method: 'POST', data: fields });
      setSearch('');
      setNotice(`Sak ${ticketReference(ticket)} er opprettet.`);
      showTickets();
    } catch (error) {
      if (error.status === 401) {
        onSessionEnded('Økten er utløpt. Åpne brukerstøtten på nytt.');
      } else if (error.status) {
        setFormError(error.message);
      } else {
        setFormError('Kunne ikke sende saken. Prøv igjen.');
      }
    } finally {
      setSending(false);
    }
  }

  const query = search.trim().toLocaleLowerCase('nb-NO');
  const matchingTickets = tickets.filter((ticket) => {
    const searchable = `${ticket.title} ${ticket.id} ${ticketReference(ticket)}`;
    return searchable.toLocaleLowerCase('nb-NO').includes(query);
  });

  let sendLabel = 'Send inn sak';
  if (sending) {
    sendLabel = 'Sender saken …';
  }

  let refreshLabel = 'Oppdater listen';
  if (loadError) {
    refreshLabel = 'Prøv igjen';
  }

  let ticketList;
  if (loading) {
    ticketList = <p className="support-list-message" role="status">Laster sakene dine …</p>;
  } else if (loadError) {
    ticketList = <p className="message error" role="alert">{loadError}</p>;
  } else if (matchingTickets.length === 0) {
    let message = 'Du har ingen saker ennå.';
    if (query) {
      message = 'Ingen saker passer med søket.';
    }
    ticketList = <p className="support-list-message" role="status">{message}</p>;
  } else {
    ticketList = (
      <ul className="support-cases" aria-label="Søkeresultater">
        {matchingTickets.map((ticket) => {
          const status = ticketStatuses.find((item) => item.value === ticket.status);
          return (
            <li key={ticket.id}>
              <button type="button" onClick={() => openTicket(ticket)}>
                <span className="support-case-text">
                  <span className="support-case-title">{ticket.title}</span>
                  <span className="support-case-meta">
                    {ticketReference(ticket)} <time dateTime={ticket.updatedAt}>{formatDate(ticket.updatedAt)}</time>
                  </span>
                </span>
                <span className={`pill ${status?.style || ''}`}>{ticket.status}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <Header client />
      <main className="support-page" aria-labelledby="support-title">
        <section className="support-intro">
          <div className="support-scene" aria-hidden="true">
            <div className="support-scene-base" />
            <div className="support-scene-stars" />
          </div>
          <div className="support-hero-copy">
            <h1 id="support-title">Hva trenger du hjelp med?</h1>
            <p>Meld inn et IT-problem. Du får et saksnummer og kan følge statusen her.</p>
          </div>
        </section>

        <div className="support-layout">
          <section className="support-work" aria-labelledby="support-work-title">
            <div className="support-switch" role="group" aria-label="Velg oppgave">
              <button type="button" aria-pressed={view === 'new'} onClick={showNewTicket} disabled={sending}>Ny sak</button>
              <button type="button" aria-pressed={view === 'find'} onClick={showTickets} disabled={sending}>Finn sak</button>
            </div>

            <div className="support-view">
              {view === 'new' && (
                <>
                  <h2 id="support-work-title">Meld inn en sak</h2>
                  <form className="support-form" onSubmit={submitTicket}>
                    <fieldset disabled={sending}>
                      <label htmlFor="support-ticket-reporter">Meldt av</label>
                      <input id="support-ticket-reporter" name="reporter" maxLength={100} placeholder="Fiktivt navn" required />

                      <label htmlFor="support-ticket-title">Tittel</label>
                      <input id="support-ticket-title" name="title" maxLength={120} placeholder="For eksempel Skriveren svarer ikke" required />

                      <label htmlFor="support-ticket-description">Beskrivelse</label>
                      <textarea id="support-ticket-description" name="description" rows={4} maxLength={2000} placeholder="Hva skjedde, og hva har du prøvd?" required />

                      <label htmlFor="support-ticket-priority">Prioritet</label>
                      <select id="support-ticket-priority" name="priority" defaultValue="Normal">
                        <option>Lav</option>
                        <option>Normal</option>
                        <option>Høy</option>
                      </select>
                      {formError && <p className="message error" role="alert">{formError}</p>}
                      <button className="button button-primary" type="submit" disabled={sending}>
                        {sendLabel}
                      </button>
                    </fieldset>
                  </form>
                </>
              )}
              {view === 'find' && (
                <>
                  <h2 id="support-work-title" tabIndex={-1} ref={findHeading}>Mine saker</h2>
                  {notice && <p className="message" role="status">{notice}</p>}
                  <label htmlFor="support-search">Søk på saksnummer eller tittel</label>
                  <input id="support-search" type="search" placeholder="For eksempel #001" value={search} onChange={(event) => setSearch(event.target.value)} />
                  {ticketList}
                  <button className="button button-secondary support-refresh" type="button" onClick={showTickets} disabled={loading}>
                    {refreshLabel}
                  </button>
                </>
              )}
            </div>
          </section>

          <aside className="support-note" aria-labelledby="support-note-title">
            <h2 id="support-note-title">Bruk fiktive opplysninger</h2>
            <p>Velg et oppdiktet navn. Hold passord og kundeopplysninger utenfor saken.</p>
          </aside>
        </div>
      </main>
      {selectedTicket && (
        <TicketDialog ticket={selectedTicket} isAdmin={false} onDismiss={dismissTicket} />
      )}
    </>
  );
}

export default Support;

/*
view velger mellom skjemaet og lista.
loadTickets henter lista. AbortController avbryter et gammelt svar når du bytter eller oppdaterer.
showTickets åpner lista og øker loadAttempt, så useEffect henter på nytt.
submitTicket sender skjemaet og viser saksnummeret fra serveren.
matchingTickets finner egne saker på tittel eller nummer. ticketList viser resultatet eller en melding.
*/
