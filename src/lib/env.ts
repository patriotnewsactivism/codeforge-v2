export function validateEnv(): string | null {
  // VITE_API_URL is optional: an empty or undefined value means the API
  // lives on the same origin as the SPA (the Docker backend serves both),
  // so there is nothing to fail on. The API client defaults to same-origin
  // in that case.
  return null;
}
