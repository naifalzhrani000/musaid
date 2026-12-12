import {setTimeout as delay} from 'node:timers/promises';

export async function waitForHealth(port, child, timeoutMs = 60000) {
  const url = `http://127.0.0.1:${port}/healthz`;
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Server on port ${port} exited early with code ${child.exitCode}`);
    }
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(1000)});
      if (response.ok) return;
      lastError = new Error(`Health check returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(`Server on port ${port} did not become healthy within ${timeoutMs}ms: ${lastError}`);
}
