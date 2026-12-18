// Strictly in-memory session token storage (never persisted to localStorage or sessionStorage)
let activeSessionToken: string | null = null;

export function getSessionToken(): string | null {
  return activeSessionToken;
}

export function setSessionToken(token: string | null): void {
  activeSessionToken = token;
}

export function clearSessionToken(): void {
  activeSessionToken = null;
}
