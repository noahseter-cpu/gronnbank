export async function request(path, { method = 'GET', data, signal } = {}) {
  const config = { method, signal };
  if (data !== undefined) {
    config.headers = { 'Content-Type': 'application/json' };
    config.body = JSON.stringify(data);
  }

  // Nettleseren sender øktinformasjonskapselen med kall til samme adresse.
  const response = await fetch(path, config);
  if (response.status === 204) return;

  if (!response.ok) {
    let message = 'Forespørselen kunne ikke fullføres. Prøv igjen.';
    if (response.headers.get('content-type')?.includes('application/json')) {
      const result = await response.json();
      message = result.error || message;
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.json();
}
