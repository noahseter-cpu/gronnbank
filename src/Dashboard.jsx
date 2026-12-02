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
        if (!controller.signal.aborted) {
          setTickets(records);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          onSessionEnded('Økten er utløpt. Logg inn på nytt.');
        } else {
          setLoadError('Kunne ikke laste sakene. Prøv igjen.');
        }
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

  function openNewTicket() {
    setEditor({ ticket: null });
  }

  function openTicket(ticket) {
    setEditor({ ticket });
  }

  function dismissTicket() {
    setEditor(null);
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
    try {
      if (editing) {
        const ticket = await request(`/api/tickets/${editor.ticket.id}`, { method: 'PATCH', data: fields });
        recordSaved(ticket, 'oppdatert');
        return;
      }

      const ticket = await request('/api/tickets', { method: 'POST', data: fields });
      setStatus('Alle');
      setSearch('');
      recordSaved(ticket, 'opprettet');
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
  const listTitle = ticketStatuses.find((item) => item.value === status).title;
  const visibleTickets = tickets
    .filter((ticket) => {
      if (status !== 'Alle' && ticket.status !== status) return false;
      const searchable = `${ticket.title} ${ticket.reporter} ${ticket.id} ${ticketReference(ticket)}`;
      return searchable.toLocaleLowerCase('nb-NO').includes(query);
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.id - left.id);

  let ticketList;
  if (loading) {
    ticketList = <p className="empty-state" role="status">Laster saker …</p>;
  } else if (loadError) {
    ticketList = (
      <div className="empty-state load-error">
        <p role="alert">{loadError}</p>
        <button className="button button-secondary" type="button" onClick={retryLoad}>Last sakene på nytt</button>
      </div>
    );
  } else if (visibleTickets.length > 0) {
    ticketList = <TicketTable tickets={visibleTickets} onOpenTicket={openTicket} />;
  } else if (tickets.length === 0) {
    ticketList = <p className="empty-state" role="status">Ingen saker er registrert ennå.</p>;
  } else {
    ticketList = <p className="empty-state" role="status">Ingen saker passer med søket og filteret.</p>;
  }

  return (
    <>
      <Header user={user} onLogout={logout} loggingOut={loggingOut} />
      <main className="dashboard" aria-labelledby="dashboard-title">
        <div className="page-head">
          <div>
            <h1 id="dashboard-title" tabIndex={-1} ref={title}>Saksbehandling</h1>
            <p>Se og behandle saker for GrønnBank i Ski.</p>
          </div>
          <button className="button button-primary" type="button" disabled={loading || Boolean(loadError)} onClick={openNewTicket}>
            <span aria-hidden="true">+</span> Ny sak
          </button>
        </div>

        <TicketStatusFilters
          tickets={tickets}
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
          {ticketList}
        </section>
      </main>
      {editor && (
        <TicketDialog
          key={editor.ticket?.id ?? 'new'}
          ticket={editor.ticket}
          isAdmin={isAdmin}
          onDismiss={dismissTicket}
          onSave={saveTicket}
          onCloseTicket={closeTicket}
        />
      )}
    </>
  );
}

export default Dashboard;

/*
editor holder saken i dialogen. ticket: null betyr at admin oppretter en ny sak.
loadTickets henter lista fra serveren. retryLoad starter hentingen på nytt.
recordSaved bytter ut den lagrede saken og beholder resten av lista.
saveTicket sender POST for en ny sak og PATCH for en endring.
closeTicket sender løsningsnotatet når admin avslutter saken.
visibleTickets filtrerer på status og søk. ticketList velger hva lista viser.
*/
