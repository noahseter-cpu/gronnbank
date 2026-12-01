const dateFormat = new Intl.DateTimeFormat('nb-NO', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Oslo',
});

export function formatDate(value) {
  return dateFormat.format(new Date(value));
}

export function ticketReference(ticket) {
  return `#${String(ticket.id).padStart(3, '0')}`;
}
