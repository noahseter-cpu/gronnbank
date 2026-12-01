import React from 'react';
import { formatDate, ticketReference } from './ticketFormat.js';
import { ticketStatuses } from './ticketStatuses.js';

function Pill({ label, style = '' }) {
  return <span className={`pill ${style}`.trim()}>{label}</span>;
}

// tickets kommer fra Dashboard. map lager én tabellrad per sak.
export default function TicketTable({ tickets, onOpenTicket }) {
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
          {tickets.map((ticket) => (
            <tr key={ticket.id}>
              <td>
                <button className="ticket-link" type="button" onClick={() => onOpenTicket(ticket)}>
                  {ticket.title}
                </button>
                <span className="ticket-ref">{ticketReference(ticket)}</span>
              </td>
              <td>{ticket.reporter}</td>
              <td><Pill label={ticket.priority} style={ticket.priority === 'Høy' ? 'pill-high' : ''} /></td>
              <td><Pill label={ticket.status} style={ticketStatuses.find(({ value }) => value === ticket.status)?.style} /></td>
              <td><time dateTime={ticket.updatedAt}>{formatDate(ticket.updatedAt)}</time></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
