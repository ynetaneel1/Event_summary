const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{15,100}$/;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * Fetches a Google Drive image by file ID using public image endpoints.
 */
export async function fetchDriveImageResponse(fileId: string): Promise<Response | null> {
  const candidates = [
    `https://lh3.googleusercontent.com/d/${fileId}=w1600`,
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`,
  ];

  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { Accept: 'image/*' },
      });
      if (!res.ok) continue;

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) continue;

      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) continue;

      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    } catch {
      // Try next source URL
    }
  }

  return null;
}

/**
 * Netlify Function handler serving same-origin Drive image blobs for Web Share.
 */
export default async (req: Request): Promise<Response> => {
  if (req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  if (!FILE_ID_PATTERN.test(fileId)) {
    return new Response('Invalid file id', { status: 400 });
  }

  const imageRes = await fetchDriveImageResponse(fileId);
  if (!imageRes) {
    return new Response('Image unavailable', { status: 404 });
  }
  return imageRes;
};
