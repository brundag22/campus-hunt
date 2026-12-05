import { Router } from 'express';
import { registerClient, attachStream } from '../services/broadcastService.js';

const router = Router();

router.get('/', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const { client, close } = registerClient();
  attachStream(client, res);

  req.on('close', close);
  req.on('error', close);
});

export default router;
