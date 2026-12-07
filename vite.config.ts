import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import mediaHandler from './netlify/functions/media.mts'

function localMediaProxyPlugin(): Plugin {
  return {
    name: 'local-media-proxy',
    configureServer(server) {
      server.middlewares.use('/.netlify/functions/media', async (req, res) => {
        const origin = `http://${req.headers.host || 'localhost'}`;
        const webReq = new Request(`${origin}/.netlify/functions/media${req.url || ''}`, {
          method: req.method || 'GET',
        });
        const webRes = await mediaHandler(webReq);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localMediaProxyPlugin()],
})
