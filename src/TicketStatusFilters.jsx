import React from 'react';
import { ticketStatuses } from './ticketStatuses.js';

function TicketStatusFilters({ tickets, selectedStatus, onSelectStatus }) {
  function countTickets(status) {
    if (status === 'Alle') return tickets.length;
    const matchingTickets = tickets.filter((ticket) => ticket.status === status);
    return matchingTickets.length;
  }

  return (
    <div className="status-filters" role="group" aria-label="Filtrer på status">
      {ticketStatuses.map((status) => {
        return (
          <button
            className="status-filter"
            key={status.value}
            type="button"
            aria-pressed={selectedStatus === status.value}
            onClick={() => onSelectStatus(status.value)}
          >
            <span>{status.label}</span>
            <strong>{countTickets(status.value)}</strong>
          </button>
        );
      })}
    </div>
  );
}

export default TicketStatusFilters;

/*
countTickets teller alle sakene brukeren har tilgang til med den valgte statusen.
*/
