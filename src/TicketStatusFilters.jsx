import React from 'react';
import { ticketStatuses } from './ticketStatuses.js';

function TicketStatusFilters({ tickets, allTicketsLabel, selectedStatus, onSelectStatus }) {
  function countTickets(status) {
    if (status === 'Alle') return tickets.length;
    return tickets.filter((ticket) => ticket.status === status).length;
  }

  return (
    <div className="status-filters" role="group" aria-label="Filtrer på status">
      {ticketStatuses.map((status) => {
        let label = status.label;
        if (status.value === 'Alle') label = allTicketsLabel;

        return (
          <button
            className="status-filter"
            key={status.value}
            type="button"
            aria-pressed={selectedStatus === status.value}
            onClick={() => onSelectStatus(status.value)}
          >
            <span>{label}</span>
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
allTicketsLabel vises som Mine saker for normal og Alle saker for admin.
*/
