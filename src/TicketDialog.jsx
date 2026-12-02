import React, { useEffect, useRef, useState } from "react";
import { formatDate, ticketReference } from "./ticketFormat.js";

function TicketDialog({ ticket, isAdmin, onDismiss, onSave, onCloseTicket }) {
  const isClosed = ticket?.status === "Avsluttet";
  const readOnly = Boolean(ticket) && (isClosed || !isAdmin);
  const editor = useRef(null);
  const closeDialog = useRef(null);
  const [fields, setFields] = useState({
    title: ticket?.title ?? "",
    reporter: ticket?.reporter ?? "",
    description: ticket?.description ?? "",
    priority: ticket?.priority ?? "Normal",
    status: ticket?.status ?? "Åpen",
    resolution: ticket?.resolution ?? ""
  });
  const [confirming, setConfirming] = useState(false);
  const [closeResolution, setCloseResolution] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closeError, setCloseError] = useState("");

  useEffect(() => {
    const dialog = editor.current;
    const opener = document.activeElement;
    dialog.showModal();
    if (readOnly) dialog.querySelector("#dismiss-ticket").focus();
    else dialog.querySelector("#title").focus();

    return () => {
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement) {
        requestAnimationFrame(() => {
          if (!dialog.isConnected && opener.isConnected && document.activeElement === document.body) {
            opener.focus();
          }
        });
      }
    };
  }, [readOnly]);

  useEffect(() => {
    if (!confirming) return;
    const dialog = closeDialog.current;
    dialog.showModal();
    dialog.querySelector("#close-resolution").focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [confirming]);

  function updateField(event) {
    const { name, value } = event.target;
    setFields((previous) => ({ ...previous, [name]: value }));
  }

  function dismissEditor() {
    if (busy) return;
    editor.current.close();
    onDismiss();
  }

  function dismissConfirmation() {
    if (busy) return;
    closeDialog.current.close();
    setConfirming(false);
  }

  function cancelEditor(event) {
    event.preventDefault();
    dismissEditor();
  }

  function cancelConfirmation(event) {
    event.preventDefault();
    dismissConfirmation();
  }

  async function saveTicket(event) {
    event.preventDefault();
    if (readOnly || busy) return;
    setError("");
    setBusy(true);
    try {
      if (ticket) {
        await onSave(fields);
      } else {
        const { title, reporter, description, priority } = fields;
        await onSave({ title, reporter, description, priority });
      }
    } catch (problem) {
      setError(problem.message || "Kunne ikke lagre saken. Prøv igjen.");
    } finally {
      setBusy(false);
    }
  }

  function showConfirmation() {
    if (readOnly) return;
    const editableKeys = ["title", "reporter", "description", "priority", "status"];
    const hasUnsavedChanges = editableKeys.some((key) => fields[key] !== ticket[key]);
    if (hasUnsavedChanges) {
      setError("Lagre endringene før du avslutter saken.");
      return;
    }

    setError("");
    setCloseError("");
    setCloseResolution(fields.resolution);
    setConfirming(true);
  }

  async function confirmClosure(event) {
    event.preventDefault();
    if (readOnly || busy) return;
    if (!closeResolution.trim()) {
      setCloseError("Skriv inn et løsningsnotat.");
      return;
    }
    setCloseError("");
    setBusy(true);

    try {
      await onCloseTicket(closeResolution);
    } catch (problem) {
      setCloseError(problem.message || "Kunne ikke avslutte saken. Prøv igjen.");
    } finally {
      setBusy(false);
    }
  }

  let dialogTitle = "Ny sak";
  if (isClosed) dialogTitle = "Avsluttet sak";
  else if (readOnly) dialogTitle = "Saksdetaljer";
  else if (ticket) dialogTitle = "Rediger sak";

  return (
    <>
      <dialog
        ref={editor}
        aria-labelledby="ticket-dialog-title"
        onCancel={cancelEditor}
      >
        <form onSubmit={saveTicket}>
          <div className="dialog-head">
            <div>
              {ticket && (
                <p className="ticket-number">
                  {ticketReference(ticket)}
                  {ticket.closedAt && ` · Avsluttet ${formatDate(ticket.closedAt)}`}
                </p>
              )}
              <h2 id="ticket-dialog-title">{dialogTitle}</h2>
            </div>
            <button
              className="button button-icon"
              id="dismiss-ticket"
              type="button"
              aria-label="Lukk saksdetaljer"
              disabled={busy}
              onClick={dismissEditor}
            >
              ×
            </button>
          </div>
          <fieldset disabled={busy}>
            <label htmlFor="title">Tittel</label>
            <input id="title" name="title" maxLength={120} required readOnly={readOnly} value={fields.title} onChange={updateField} />

            <label htmlFor="reporter">Meldt av</label>
            <input id="reporter" name="reporter" maxLength={100} required readOnly={readOnly} value={fields.reporter} onChange={updateField} />

            <label htmlFor="description">Beskrivelse</label>
            <textarea id="description" name="description" maxLength={2000} rows={4} required readOnly={readOnly} value={fields.description} onChange={updateField} />

            <div className="field-row">
              <div>
                <label htmlFor="priority">Prioritet</label>
                <select id="priority" name="priority" disabled={readOnly} value={fields.priority} onChange={updateField}>
                  <option>Lav</option>
                  <option>Normal</option>
                  <option>Høy</option>
                </select>
              </div>
              {ticket && (
                <div>
                  <label htmlFor="status">Status</label>
                  <select id="status" name="status" disabled={readOnly} value={fields.status} onChange={updateField}>
                    <option>Åpen</option>
                    <option>Pågår</option>
                    <option>Løst</option>
                    {isClosed && <option>Avsluttet</option>}
                  </select>
                </div>
              )}
            </div>
            {ticket && (
              <>
                <label htmlFor="resolution">Løsningsnotat</label>
                <textarea
                  id="resolution"
                  name="resolution"
                  maxLength={2000}
                  rows={3}
                  required={fields.status === "Løst"}
                  readOnly={readOnly}
                  value={fields.resolution}
                  onChange={updateField}
                />
              </>
            )}
          </fieldset>
          {error && <p className="message error" role="alert">{error}</p>}
          {!readOnly && (
            <div className="dialog-actions">
              {ticket && (
                <button className="button button-secondary" type="button" disabled={busy} onClick={showConfirmation}>
                  Avslutt sak
                </button>
              )}
              <button className="button button-primary" type="submit" disabled={busy}>
                {ticket ? "Lagre endringer" : "Opprett sak"}
              </button>
            </div>
          )}
        </form>
      </dialog>

      {confirming && (
        <dialog
          ref={closeDialog}
          aria-labelledby="close-dialog-title"
          onCancel={cancelConfirmation}
        >
          <form id="close-form" onSubmit={confirmClosure}>
            <div className="dialog-head">
              <h2 id="close-dialog-title">Avslutt sak</h2>
              <button
                className="button button-icon"
                type="button"
                aria-label="Lukk avslutning"
                disabled={busy}
                onClick={dismissConfirmation}
              >
                ×
              </button>
            </div>
            <p>Saken blir skrivebeskyttet etter at den er avsluttet.</p>
            <label htmlFor="close-resolution">Løsningsnotat</label>
            <textarea
              id="close-resolution"
              name="resolution"
              maxLength={2000}
              rows={4}
              required
              disabled={busy}
              value={closeResolution}
              onChange={(event) => setCloseResolution(event.target.value)}
            />
            {closeError && <p className="message error" role="alert">{closeError}</p>}
            <div className="dialog-actions">
              <button className="button button-primary" type="submit" disabled={busy}>
                Bekreft avslutning
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}

export default TicketDialog;

/*
readOnly gjør avsluttede saker og normalbrukerens eksisterende saker skrivebeskyttet.
fields lagrer skjemafeltene. updateField oppdaterer feltet brukeren endret.
cancelEditor og cancelConfirmation bruker samme lukkeregler for Escape som for knappene.
saveTicket sender feltene til Dashboard når brukeren oppretter eller endrer en sak.
showConfirmation åpner løsningsnotatet når endringene er lagret.
confirmClosure sender løsningsnotatet til Dashboard.
*/
