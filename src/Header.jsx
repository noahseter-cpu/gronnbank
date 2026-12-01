import React from 'react';

function Header({ user, onLogout, loggingOut, client = false }) {
  let roleName = 'Vanlig bruker';
  if (user?.role === 'admin') roleName = 'Administrator';

  return (
    <header className={client ? 'topbar topbar-client' : 'topbar'}>
      <div className="topbar-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>GrønnBank</span>
        </div>
        {client && <span className="header-service">Brukerstøtte</span>}
        {user && (
          <div className="user-menu">
            <span>
              <span id="user-name">{user.username} · </span>
              <span>{roleName}</span>
            </span>
            <button className="button button-quiet" type="button" onClick={onLogout} disabled={loggingOut}>
              Logg ut
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export default Header;

/*
roleName viser rollen serveren sendte da brukeren logget inn.
*/
