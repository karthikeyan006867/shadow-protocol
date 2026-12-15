type TokenGetter = () => Promise<string | null>;

let activeTokenGetter: TokenGetter | null = null;

export function registerClerkTokenGetter(getter: TokenGetter | null): void {
  activeTokenGetter = getter;
}

export async function getClerkBearerToken(): Promise<string | null> {
  if (!activeTokenGetter) return null;
  try {
    return await activeTokenGetter();
  } catch {
    return null;
  }
}

export async function buildAuthHeaders(): Promise<Record<string, string>> {
  const token = await getClerkBearerToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}
