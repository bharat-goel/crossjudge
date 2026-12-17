// A local judge over llama-server's OpenAI-compatible API. The prompt goes as one user
// message with no system prompt; sampling is whatever predictions.json registered.
// Reasoning is off for every local judge: gemma 4 reasons by default and, at a 256-token
// budget, spent all of it thinking and never reached a verdict (found on a live canary).
// Sonnet's judge did not reason either, so this keeps the judges comparable.
export const LOCAL = {
  gemma: { model: "gemma-4-12B-it-QAT-Q4_0", alias: "gemma", port: 8771 },
  qwen4: { model: "Qwen4-35B-A3B-UD-Q3_K_XL", alias: "qwen4", port: 8771, sampling: { temperature: 1.0, top_p: 0.95, top_k: 20, min_p: 0.0 } },
};
export const localUrl = (port) => `http://127.0.0.1:${port}/v1/chat/completions`;

const FATAL = new Set(["ECONNREFUSED", "ECONNRESET", "EPIPE", "UND_ERR_SOCKET", "UND_ERR_CLOSED"]);

/**
 * @returns {Promise<{ok:true,out:string,finish:string|null,latencyMs:number}|{ok:false,error:string,fatal:boolean}>}
 * fatal = the server is gone (refused/reset); a timeout or HTTP error is retryable.
 */
export async function callLocal({ url, prompt, sampling, timeoutMs = 180000, model }) {
  const t0 = Date.now();
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(model && { model }), messages: [{ role: "user", content: prompt }], max_tokens: 512, reasoning_effort: "none", ...sampling }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const code = e.cause?.code ?? e.code;
    if (e.name === "TimeoutError") return { ok: false, error: `timeout after ${timeoutMs} ms`, fatal: false };
    return { ok: false, error: `${code ?? e.name}: ${e.cause?.message ?? e.message}`, fatal: FATAL.has(code) || e.name === "TypeError" };
  }
  let body;
  try {
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`, fatal: false };
    body = await res.json();
  } catch (e) {
    return { ok: false, error: `server dropped the response mid-body: ${e.cause?.message ?? e.message}`, fatal: true };
  }
  const choice = body.choices?.[0] ?? {};
  const out = String(choice.message?.content ?? "").trim();
  const finish = choice.finish_reason ?? null;
  // An empty answer is not an answer: retry, then stop. Recording it would turn a
  // misconfiguration (e.g. reasoning eating the whole budget) into a column of FAILs.
  if (!out) return { ok: false, error: `empty answer (finish=${finish}${body.error ? `, error=${JSON.stringify(body.error).slice(0, 120)}` : ""})`, fatal: false };
  return { ok: true, out, finish, latencyMs: Date.now() - t0 };
}

/** Refuse unless the server on this port is serving the judge we think it is (llama-server --alias). */
export async function assertServed(url, alias) {
  const models = await fetch(url.replace(/\/chat\/completions$/, "/models")).then((r) => r.json());
  const ids = (models.data ?? []).map((m) => m.id);
  if (!ids.includes(alias)) throw new Error(`the server on ${new URL(url).host} is serving "${ids.join(", ")}", not "${alias}"`);
}
