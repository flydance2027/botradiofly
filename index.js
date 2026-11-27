const http = require('http');
const https = require('https');

const STREAM_URL = 'https://stream.zeno.fm/67ep5htcxf9uv';
const PORT = process.env.PORT || 3000;

let bytesReceived = 0;
let isConnected = false;
let lastDataTime = Date.now();
let reconnectCount = 0;
let currentRequest = null;

function connectStream(targetUrl = STREAM_URL) {
  if (currentRequest) {
    currentRequest.destroy();
    currentRequest = null;
  }

  const client = targetUrl.startsWith('https') ? https : http;
  const options = {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept': '*/*',
      'Connection': 'keep-alive',
      'Icy-MetaData': '0'
    }
  };

  currentRequest = client.get(targetUrl, options, (res) => {
    // Zeno.fm redirige a sus nodos de balanceo (ej. node-xx.zeno.fm)
    if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.resume();
      return connectStream(res.headers.location);
    }

    if (res.statusCode !== 200) {
      isConnected = false;
      res.resume();
      return scheduleReconnect(10000);
    }

    isConnected = true;
    lastDataTime = Date.now();
    console.log(`[OK] Conectado al flujo de audio.`);

    res.on('data', (chunk) => {
      bytesReceived += chunk.length;
      lastDataTime = Date.now();
    });

    res.on('end', () => {
      isConnected = false;
      scheduleReconnect(3000);
    });

    res.on('error', () => {
      isConnected = false;
      scheduleReconnect(5000);
    });
  });

  currentRequest.on('error', () => {
    isConnected = false;
    scheduleReconnect(5000);
  });
}

function scheduleReconnect(delay) {
  reconnectCount++;
  setTimeout(() => connectStream(STREAM_URL), delay);
}

// Perro guardián (Watchdog): si pasan 25 segundos sin recibir audio, fuerza reconexión
setInterval(() => {
  if (isConnected && (Date.now() - lastDataTime > 25000)) {
    console.log('[Watchdog] Stream congelado. Reiniciando conexión...');
    isConnected = false;
    connectStream(STREAM_URL);
  }
}, 15000);

// Servidor HTTP para mantener vivo el Web Service de Render
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    status: '24/7_ACTIVE',
    listening: isConnected,
    mb_downloaded: (bytesReceived / (1024 * 1024)).toFixed(2),
    reconnects: reconnectCount,
    uptime_hours: (process.uptime() / 3600).toFixed(2)
  }));
});

server.listen(PORT, () => {
  console.log(`Bot 24/7 escuchando en puerto ${PORT}`);
  connectStream();
});