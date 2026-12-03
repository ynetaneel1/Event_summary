import type {
  ApiBootstrapResponse,
  RequestOtpResponse,
  SubmitEventPayload,
  SubmitEventResponse,
  VerifyOtpResponse,
} from './types';

export const API_URL =
  'https://script.google.com/macros/s/AKfycbwXsFNCX-Mdqh6Ljv7V21-6kkwWrOyqeLAnFV-TSQ4fOI4hHzeNWPVAWk9tWnzh8-BK/exec';

export const STORAGE_TOKEN_KEY = 'migdal_oz_session_token';

export function getStoredSessionToken(): string {
  try {
    return localStorage.getItem(STORAGE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

async function postToBackend<T extends { status?: string; message?: string }>(
  body: Record<string, unknown>,
  defaultErrorMessage: string
): Promise<T> {
  const res = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`שגיאת שרת (${res.status})`);
  }

  const data = (await res.json()) as T;
  if (data.status !== 'success' && data.status !== 'ok') {
    throw new Error(data.message || defaultErrorMessage);
  }
  return data;
}

export async function requestLoginOtp(email: string): Promise<RequestOtpResponse> {
  return postToBackend<RequestOtpResponse>(
    {
      action: 'request_otp',
      email: email.trim().toLowerCase(),
    },
    'לא ניתן לשלוח קוד אימות לכתובת זו'
  );
}

export async function verifyLoginOtp(
  email: string,
  code: string
): Promise<VerifyOtpResponse> {
  const data = await postToBackend<VerifyOtpResponse>(
    {
      action: 'verify_otp',
      email: email.trim().toLowerCase(),
      code: code.trim(),
    },
    'קוד האימות שגוי או שפג תוקפו'
  );

  if (!data.token || !data.user) {
    throw new Error('לא התקבל מפתח התחברות תקין מהשרת');
  }
  return data;
}

export async function logoutSession(token: string): Promise<void> {
  if (!token) return;
  try {
    await fetch(API_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({ action: 'logout', token }),
    });
  } catch {
    // Best-effort server logout
  }
}

export async function fetchBootstrapData(token: string): Promise<ApiBootstrapResponse> {
  const url = `${API_URL}?action=bootstrap&token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`שגיאת שרת (${res.status})`);
  }

  const data = (await res.json()) as ApiBootstrapResponse;
  if (data.status && data.status !== 'success' && data.status !== 'ok') {
    throw new Error(data.message || 'פג תוקף החיבור או שהמשתמש אינו מורשה במערכת');
  }
  return data;
}

export async function submitSecurityEvent(
  payload: SubmitEventPayload
): Promise<SubmitEventResponse> {
  const token = payload.token || getStoredSessionToken();
  return postToBackend<SubmitEventResponse>(
    {
      ...payload,
      action: 'submit_event',
      token,
    },
    'שגיאה בשמירת האירוע בשרת'
  );
}
