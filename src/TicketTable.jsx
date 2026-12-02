import React from 'react';
import { formatDate, ticketReference } from './ticketFormat.js';
import { ticketStatuses } from './ticketStatuses.js';

function TicketTable({ tickets, onOpenTicket }) {
  return (
    <div className="table-wrap" role="region" aria-label="Saksliste" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Sak</th>
            <th scope="col">Meldt av</th>
            <th scope="col">Prioritet</th>
            <th scope="col">Status</th>
            <th scope="col">Sist oppdatert</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((ticket) => {
            let priorityClass = 'pill';
            if (ticket.priority === 'Høy') {
              priorityClass = 'pill pill-high';
            }

            const status = ticketStatuses.find((item) => item.value === ticket.status);
            let statusClass = 'pill';
            if (status?.style) {
              statusClass = `pill ${status.style}`;
            }

            return (
              <tr key={ticket.id}>
                <td>
                  <button className="ticket-link" type="button" onClick={() => onOpenTicket(ticket)}>
                    {ticket.title}
                  </button>
                  <span className="ticket-ref">{ticketReference(ticket)}</span>
                </td>
                <td>{ticket.reporter}</td>
                <td><span className={priorityClass}>{ticket.priority}</span></td>
                <td><span className={statusClass}>{ticket.status}</span></td>
                <td><time dateTime={ticket.updatedAt}>{formatDate(ticket.updatedAt)}</time></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default TicketTable;

/*
tickets er lista fra Dashboard. tickets.map lager én tabellrad per sak.
priorityClass og statusClass velger fargen på merkene i raden.
*/
