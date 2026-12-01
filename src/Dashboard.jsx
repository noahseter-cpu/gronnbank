import React, { useEffect, useRef, useState } from 'react';
import { request } from './api.js';
import { ticketReference } from './ticketFormat.js';
import { ticketStatuses } from './ticketStatuses.js';
import Header from './Header.jsx';
import TicketDialog from './TicketDialog.jsx';
import TicketStatusFilters from './TicketStatusFilters.jsx';
import TicketTable from './TicketTable.jsx';

function Dashboard({ user, tickets, setTickets, onSessionEnded }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [status, setStatus] = useState('Alle');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [editor, setEditor] = useState(null);
  const title = useRef(null);
  const isActive = useRef(false);
  const isAdmin = user.role === 'admin';
  const allTicketsLabel = 'Alle saker';

  useEffect(() => {
    title.current.focus();
    isActive.current = true;
    return () => {
      isActive.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadTickets() {
      try {
        const records = await request('/api/tickets', { signal: controller.signal });
        if (!controller.signal.aborted) setTickets(records);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSessionEnded('Økten er utløpt. Logg inn på nytt.');
        else setLoadError('Kunne ikke laste sakene. Prøv igjen.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadTickets();
    return () => controller.abort();
  }, [loadAttempt, onSessionEnded, setTickets]);

  function retryLoad() {
    setLoadError('');
    setLoading(true);
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await request('/api/logout', { method: 'POST' });
      if (isActive.current) onSessionEnded();
    } catch (error) {
      if (!isActive.current) return;
      if (error.status === 401) onSessionEnded();
      else setNotice({ text: 'Kunne ikke logge ut. Prøv igjen.', error: true });
    } finally {
      setLoggingOut(false);
    }
  }

  function recordSaved(ticket, action) {
    if (!isActive.current) return;
    setTickets((previous) => [ticket, ...previous.filter((item) => item.id !== ticket.id)]);
    setEditor(null);
    setNotice({ text: `Sak ${ticketReference(ticket)} er ${action}.` });
  }

  async function saveTicket(fields) {
    const editing = editor.ticket !== null;
    if (editing && !isAdmin) return;
    const path = editing ? `/api/tickets/${editor.ticket.id}` : '/api/tickets';
    try {
      const ticket = await request(path, { method: editing ? 'PATCH' : 'POST', data: fields });
      if (!editing) {
        setStatus('Alle');
        setSearch('');
      }
      recordSaved(ticket, editing ? 'oppdatert' : 'opprettet');
    } catch (error) {
      if (!isActive.current) return;
      if (error.status === 401) onSessionEnded('Økten er utløpt. Logg inn på nytt.');
      else throw error;
    }
  }

  async function closeTicket(resolution) {
    if (!isAdmin) return;
    try {
      const ticket = await request(`/api/tickets/${editor.ticket.id}/close`, {
        method: 'POST',
        data: { resolution },
      });
      recordSaved(ticket, 'avsluttet');
    } catch (error) {
      if (!isActive.current) return;
      if (error.status === 401) onSessionEnded('Økten er utløpt. Logg inn på nytt.');
      else throw error;
    }
  }

  const query = search.trim().toLocaleLowerCase('nb-NO');
  let listTitle = allTicketsLabel;
  if (status !== 'Alle') {
    listTitle = ticketStatuses.find(({ value }) => value === status).title;
  }
  const visibleTickets = tickets
    .filter((ticket) => {
      const matchesStatus = status === 'Alle' || ticket.status === status;
      const searchable = `${ticket.title} ${ticket.reporter} ${ticket.id} ${ticketReference(ticket)}`;
      return matchesStatus && searchable.toLocaleLowerCase('nb-NO').includes(query);
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.id - left.id);

  return (
    <>
      <Header user={user} onLogout={logout} loggingOut={loggingOut} />
      <main className="dashboard" aria-labelledby="dashboard-title">
        <div className="page-head">
          <div>
            <h1 id="dashboard-title" tabIndex={-1} ref={title}>Saksbehandling</h1>
            <p>Se og behandle saker for GrønnBank i Ski.</p>
          </div>
          <button className="button button-primary" type="button" disabled={loading || Boolean(loadError)} onClick={() => setEditor({ ticket: null })}>
            <span aria-hidden="true">+</span> Ny sak
          </button>
        </div>

        <TicketStatusFilters
          tickets={tickets}
          allTicketsLabel={allTicketsLabel}
          selectedStatus={status}
          onSelectStatus={setStatus}
        />

        {notice && (
          <p className={notice.error ? 'message error' : 'message'} role={notice.error ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}

        <section className="tickets-panel" aria-labelledby="list-title">
          <div className="list-head">
            <h2 id="list-title">{listTitle}</h2>
            <input
              type="search"
              aria-label="Søk etter sak"
              placeholder="Søk på tittel, melder eller saksnummer"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {loading && <p className="empty-state" role="status">Laster saker …</p>}
          {loadError && (
            <div className="empty-state load-error">
              <p role="alert">{loadError}</p>
              <button className="button button-secondary" type="button" onClick={retryLoad}>Last sakene på nytt</button>
            </div>
          )}
          {!loading && !loadError && (visibleTickets.length > 0 ? (
            <TicketTable tickets={visibleTickets} onOpenTicket={(ticket) => setEditor({ ticket })} />
          ) : (
            <p className="empty-state" role="status">
              {tickets.length === 0 ? 'Ingen saker er registrert ennå.' : 'Ingen saker passer med søket og filteret.'}
            </p>
          ))}
        </section>
      </main>
      {editor && (
        <TicketDialog
          key={editor.ticket?.id ?? 'new'}
          ticket={editor.ticket}
          isAdmin={isAdmin}
          onDismiss={() => setEditor(null)}
          onSave={saveTicket}
          onCloseTicket={closeTicket}
        />
      )}
    </>
  );
}

export default Dashboard;

/*
isAdmin sjekker rollen fra serveren og bestemmer hvem som får redigere i appen.
loadTickets henter sakslista. Serveren avgjør hvilke saker brukeren får se.
recordSaved legger inn saken fra serveren og beholder resten av lista.
saveTicket oppretter nye saker og lagrer endringer.
closeTicket sender admin sitt løsningsnotat til serveren og avslutter saken.
visibleTickets velger sakene som passer til statusen og søket.
*/
