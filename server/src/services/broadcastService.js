// Server-Sent Events broadcast hub.
// Provides near real-time updates to the organizer dashboard and leaderboard
// without requiring WebSockets. Clients connect to GET /api/events.

const clients = new Set();

function formatSSE(data, event) {
  const payload = JSON.stringify(data);
  if (event) {
    return `event: ${event}\ndata: ${payload}\n\n`;
  }
  return `data: ${payload}\n\n`;
}

/**
 * Register a new SSE client. Returns a close function.
 * The HTTP handler must call attachStream(client, res) to wire the response.
 */
export function registerClient() {
  const client = { stream: null, closed: false };
  clients.add(client);

  return {
    client,
    close() {
      if (client.closed) return;
      client.closed = true;
      clients.delete(client);
    },
  };
}

/**
 * Broadcast a change event to all connected SSE clients.
 * @param {string} type - 'teams' | 'qrs' | 'scan' | 'leaderboard'
 * @param {any} payload
 */
export function broadcast(type, payload) {
  const message = formatSSE({ type, timestamp: Date.now(), ...payload }, type);
  const encoder = new TextEncoder();
  const chunk = encoder.encode(message);

  for (const client of clients) {
    if (client.closed || !client.stream) continue;
    try {
      client.stream.write(chunk);
    } catch {
      // Individual write failures are cleaned up on the client's close/error event.
    }
  }
}

/**
 * Attach a writable response stream to a client (called by the HTTP SSE handler).
 */
export function attachStream(client, stream) {
  client.stream = stream;
  // Initial heartbeat + hello
  stream.write(`data: ${JSON.stringify({ type: 'hello', timestamp: Date.now() })}\n\n`);
}

export function clientCount() {
  return clients.size;
}
