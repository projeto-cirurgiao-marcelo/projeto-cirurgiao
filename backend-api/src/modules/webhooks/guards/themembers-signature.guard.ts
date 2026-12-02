import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as crypto from 'crypto';

/**
 * Valida o header `X-Signature` (HMAC-SHA256 em hex) com
 * THEMEMBERS_WEBHOOK_SECRET (o security_token do webhook no checkout
 * TheMembers). Comparação timing-safe. Inválido → 403.
 *
 * A doc oficial (webhooks-do-checkout/seguranca) se contradiz: o texto diz
 * "HMAC sobre o payload bruto", os exemplos de código assinam
 * `URL do webhook + ":" + JSON re-serializado`. Até 12/2026 só a primeira
 * forma era aceita e toda chamada real dava 403. Aceitamos as duas — ambas
 * exigem o segredo, então aceitar as duas não enfraquece nada — e logamos
 * qual bateu.
 *
 * A URL da assinatura é derivada da própria requisição. THEMEMBERS_WEBHOOK_URL
 * (opcional) = a URL exatamente como cadastrada no painel TheMembers, para
 * quando ela não coincidir com o host que o Cloud Run enxerga.
 *
 * Requer o corpo cru (Buffer) — ver express.raw para este path em main.ts.
 */
@Injectable()
export class ThemembersSignatureGuard implements CanActivate {
  private readonly logger = new Logger(ThemembersSignatureGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.get<string>('THEMEMBERS_WEBHOOK_SECRET');
    if (!secret) {
      this.logger.error('THEMEMBERS_WEBHOOK_SECRET não configurado');
      throw new ForbiddenException('webhook not configured');
    }

    const req = context.switchToHttp().getRequest<Request & { body?: Buffer }>();
    const raw = req.body;
    if (!Buffer.isBuffer(raw)) {
      this.logger.error('Corpo cru ausente (middleware express.raw não aplicado a esta rota?)');
      throw new ForbiddenException('raw body missing');
    }

    const header = req.headers['x-signature'];
    const provided = (Array.isArray(header) ? header[0] : header ?? '').trim().toLowerCase();
    const matches = (data: string | Buffer) => {
      const a = Buffer.from(crypto.createHmac('sha256', secret).update(data).digest('hex'));
      const b = Buffer.from(provided);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    };

    // URL assinada = a que a TheMembers chamou. A própria requisição diz qual é
    // (host + caminho, com barra final ou query se houver); a env é só para o
    // caso de um proxy/domínio na frente reescrever o host.
    const url = this.config.get<string>('THEMEMBERS_WEBHOOK_URL');
    const urls = [url, `https://${req.headers.host}${req.originalUrl}`].filter(Boolean);
    const normalized = normalizeJson(raw);
    if (normalized !== null && urls.some((u) => matches(`${u}:${normalized}`))) return true;
    if (matches(raw)) {
      this.logger.log('Assinatura válida na forma "corpo cru"');
      return true;
    }

    // Diagnóstico sem segredo nem conteúdo: só presença e tamanhos.
    this.logger.warn(
      `Assinatura de webhook inválida (x-signature ${provided ? `com ${provided.length} chars` : 'ausente'}, ` +
        `corpo ${raw.length} bytes, JSON ${normalized === null ? 'inválido' : 'ok'}, URLs tentadas: ${urls.join(' , ')})`,
    );
    throw new ForbiddenException('invalid signature');
  }
}

/**
 * Equivalente em JS ao `json_encode(json_decode(trim($payload)),
 * JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)` do exemplo PHP da doc.
 * ponytail: PHP e JS divergem em float com zero decimal (10.0) e inteiro
 * acima de 2^53; os payloads de acesso só têm inteiros (centavos) e ids em
 * string. Se algum evento passar a falhar só nessa forma, é aqui.
 */
function normalizeJson(raw: Buffer): string | null {
  try {
    return JSON.stringify(JSON.parse(raw.toString('utf8').trim()));
  } catch {
    return null;
  }
}
