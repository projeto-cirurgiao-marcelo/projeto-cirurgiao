import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { ThemembersSignatureGuard } from './themembers-signature.guard';

const SECRET = 'segredo-de-teste';
const URL = 'https://api.exemplo.app/api/v1/webhooks/themembers';
// Espaços e quebra de linha de propósito: o corpo cru difere do JSON normalizado.
const BODY = Buffer.from('{ "payload": { "id": "1", "event": "release.access", "nome": "João" } }\n');

const hmac = (data: string | Buffer) => crypto.createHmac('sha256', SECRET).update(data).digest('hex');

function run(signature: string | undefined, env: Record<string, string | undefined>, host = 'interno.run.app') {
  const guard = new ThemembersSignatureGuard({ get: (k: string) => env[k] } as unknown as ConfigService);
  const req = {
    body: BODY,
    originalUrl: '/api/v1/webhooks/themembers',
    headers: { host, ...(signature === undefined ? {} : { 'x-signature': signature }) },
  };
  const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
  return guard.canActivate(ctx);
}

describe('ThemembersSignatureGuard', () => {
  const env = { THEMEMBERS_WEBHOOK_SECRET: SECRET, THEMEMBERS_WEBHOOK_URL: URL };
  const documented = hmac(`${URL}:${JSON.stringify(JSON.parse(BODY.toString()))}`);

  it('aceita a forma dos exemplos da doc: URL + ":" + JSON normalizado', () => {
    expect(run(documented, env)).toBe(true);
    expect(run(documented.toUpperCase(), env)).toBe(true);
  });

  it('aceita a forma "corpo cru"', () => {
    expect(run(hmac(BODY), env)).toBe(true);
  });

  it('sem THEMEMBERS_WEBHOOK_URL, usa a URL da própria requisição', () => {
    const onlySecret = { THEMEMBERS_WEBHOOK_SECRET: SECRET };
    expect(run(documented, onlySecret, 'api.exemplo.app')).toBe(true);
    expect(() => run(documented, onlySecret, 'outro.host')).toThrow(ForbiddenException);
  });

  it('recusa assinatura errada, de outra URL, ausente, e segredo não configurado', () => {
    expect(() => run('0'.repeat(64), env)).toThrow(ForbiddenException);
    expect(() => run(hmac(`https://outra.url:${JSON.stringify(JSON.parse(BODY.toString()))}`), env)).toThrow(ForbiddenException);
    expect(() => run(undefined, env)).toThrow(ForbiddenException);
    expect(() => run(documented, { THEMEMBERS_WEBHOOK_URL: URL })).toThrow(ForbiddenException);
  });
});
