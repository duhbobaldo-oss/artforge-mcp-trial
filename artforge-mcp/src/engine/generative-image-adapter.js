'use strict';

const crypto = require('node:crypto');
const fail = code => Object.assign(new Error(code), { code });
const delivered = result => ({ ...result, bytes: Buffer.from(result.bytes), source: { ...result.source } });

// No provider SDK, HTTP client, credential store, or automatic engine selection lives here.
// Providers are injected by the application owner, never registered by an MCP request.
class GenerativeImageAdapter {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.provider = options.provider || null;
    if (this.provider && !/^[A-Za-z0-9_-]{1,64}$/.test(this.provider.id || '')) throw fail('INVALID_GENERATION_PROVIDER');
    this.validatePng = options.validatePng;
    this.resolveReference = options.resolveReference;
    this.timeoutMs = Math.max(1, Math.min(120000, options.timeoutMs || 30000));
    this.retries = Math.max(0, Math.min(4, Number.isInteger(options.retries) ? options.retries : 0));
    this.maxReceipts = Math.max(1, Math.min(4096, Number.isInteger(options.maxReceipts) ? options.maxReceipts : 32));
    this.automaticRouting = options.automaticRouting === true;
    this.receipts = new Map();
  }

  status() {
    return {
      enabled: this.enabled,
      configured: Boolean(this.provider),
      provider: this.provider ? this.provider.id : null,
      referenceInput: this.provider?.supportsReferenceImage === true ? 'documentId' : null,
      automaticRouting: this.automaticRouting,
      retries: this.retries,
      maxReceipts: this.maxReceipts,
      idempotency: `process-local; maximum ${this.maxReceipts} receipts; persistent SQLite queue available via generationJobs`,
    };
  }

  async generate(request, { signal } = {}) {
    if (!this.enabled) throw fail('GENERATION_DISABLED');
    if (!this.provider || typeof this.provider.generate !== 'function' || typeof this.validatePng !== 'function') throw fail('GENERATION_UNCONFIGURED');
    if (!request || typeof request.prompt !== 'string' || !request.prompt.trim() || request.prompt.length > 6000
      || !/^[A-Za-z0-9_-]{1,96}$/.test(request.operationId || '')
      || !Number.isInteger(request.width) || !Number.isInteger(request.height)
      || request.width < 1 || request.height < 1 || request.width > 8192 || request.height > 8192) throw fail('INVALID_GENERATION_REQUEST');
    if (signal?.aborted) throw fail('GENERATION_CANCELLED');
    let referenceImage;
    if (request.documentId !== undefined) {
      if (typeof request.documentId !== 'string' || !/^doc_[A-Za-z0-9_-]{1,96}$/.test(request.documentId)) throw fail('INVALID_GENERATION_REFERENCE');
      if (this.provider.supportsReferenceImage !== true || typeof this.resolveReference !== 'function') throw fail('GENERATION_REFERENCE_UNSUPPORTED');
      referenceImage = await this.resolveReference(request.documentId);
    }
    if (signal?.aborted) throw fail('GENERATION_CANCELLED');
    const input = Object.freeze({ prompt: request.prompt, width: request.width, height: request.height,
      ...(referenceImage ? { referenceImage } : {}) });
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify({ prompt: input.prompt, width: input.width, height: input.height,
      ...(referenceImage ? { reference: { documentId: referenceImage.documentId, sha256: referenceImage.sha256 } } : {}) })).digest('hex');
    const existing = this.receipts.get(request.operationId);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw fail('GENERATION_OPERATION_CONFLICT');
      return delivered(await existing.promise);
    }
    // Fail closed rather than evicting a receipt and accidentally repeating a provider side effect.
    if (this.receipts.size >= this.maxReceipts) throw fail('GENERATION_RECEIPT_LIMIT');
    const promise = this.executeWithRetries(input, request.operationId, signal);
    this.receipts.set(request.operationId, { fingerprint, promise });
    return delivered(await promise);
  }

  async executeWithRetries(input, operationId, signal) {
    let lastError = null;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        return await this.execute(input, operationId, signal);
      } catch (err) {
        lastError = err;
        const retryable = err && (err.code === 'GENERATION_PROVIDER_ERROR' || err.code === 'GENERATION_TIMEOUT');
        if (!retryable || attempt >= this.retries || signal?.aborted) throw err;
        await new Promise((resolve) => setTimeout(resolve, Math.min(1000, 150 * (attempt + 1))));
        if (signal?.aborted) throw fail('GENERATION_CANCELLED');
      }
    }
    throw lastError;
  }

  async execute(input, operationId, signal) {
    const controller = new AbortController();
    let timer;
    let cancel;
    const stopped = new Promise((resolve, reject) => {
      cancel = () => { controller.abort(); reject(fail('GENERATION_CANCELLED')); };
      signal?.addEventListener('abort', cancel, { once: true });
      timer = setTimeout(() => { controller.abort(); reject(fail('GENERATION_TIMEOUT')); }, this.timeoutMs);
    });
    try {
      return await Promise.race([stopped, (async () => {
        let result;
        try { result = await this.provider.generate(input, { operationId, signal: controller.signal }); }
        catch { throw fail('GENERATION_PROVIDER_ERROR'); }
        if (controller.signal.aborted) throw fail('GENERATION_CANCELLED');
        const bytes = result?.bytes;
        if (result?.mimeType !== 'image/png' || !Buffer.isBuffer(bytes) || bytes.length < 33 || bytes.length > 8 * 1024 * 1024
          || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
          || bytes.toString('ascii', 12, 16) !== 'IHDR'
          || bytes.readUInt32BE(16) !== input.width || bytes.readUInt32BE(20) !== input.height) throw fail('INVALID_GENERATION_IMAGE');
        try { await this.validatePng(bytes, input); } catch { throw fail('INVALID_GENERATION_IMAGE'); }
        return { bytes: Buffer.from(bytes), mimeType: 'image/png', width: input.width, height: input.height,
          sha256: crypto.createHash('sha256').update(bytes).digest('hex'), source: { kind: 'generative-provider', provider: this.provider.id,
            ...(input.referenceImage ? { mode: 'image-to-image', referenceDocumentId: input.referenceImage.documentId,
              referenceSha256: input.referenceImage.sha256, referenceWidth: input.referenceImage.width, referenceHeight: input.referenceImage.height } : {}) } };
      })()]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
}

module.exports = { GenerativeImageAdapter };
