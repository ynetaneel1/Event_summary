import type {
  ApiBootstrapResponse,
  SubmitEventPayload,
  SubmitEventResponse,
} from './types';

export const API_URL =
  'https://script.google.com/macros/s/AKfycbwXsFNCX-Mdqh6Ljv7V21-6kkwWrOyqeLAnFV-TSQ4fOI4hHzeNWPVAWk9tWnzh8-BK/exec';

export async function fetchBootstrapData(email: string): Promise<ApiBootstrapResponse> {
  const url = `${API_URL}?email=${encodeURIComponent(email.trim())}`;
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`שגיאת שרת (${res.status})`);
  }

  const data = (await res.json()) as ApiBootstrapResponse;
  if (data.status && data.status !== 'success' && data.status !== 'ok') {
    throw new Error(data.message || 'הגישה נדחתה או שהמשתמש אינו מורשה במערכת');
  }
  return data;
}

export async function submitSecurityEvent(
  payload: SubmitEventPayload
): Promise<SubmitEventResponse> {
  const res = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`שגיאה בשליחת הדיווח (${res.status})`);
  }

  const data = (await res.json()) as SubmitEventResponse;
  if (data.status !== 'success') {
    throw new Error(data.message || 'שגיאה בשמירת האירוע בשרת');
  }
  return data;
}
