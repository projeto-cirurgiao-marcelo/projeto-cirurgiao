/**
 * Carga das transcrições: lê a legenda (subtitles_pt.vtt no CDN) de cada aula
 * HLS que ainda não tem trechos e grava em `transcript_embeddings`. É o que a
 * busca do catálogo usa para achar o que é falado nas aulas.
 *
 * Não gera embeddings nem chama IA. Pode ser interrompido e rodado de novo:
 * aula que já tem trechos é pulada.
 *
 * Uso (DATABASE_URL apontando para o banco, ex.: Cloud SQL proxy):
 *   cd backend-api
 *   npx ts-node --transpile-only scripts/index-transcripts.ts --dry-run
 *   npx ts-node --transpile-only scripts/index-transcripts.ts --limit 20
 *   npx ts-node --transpile-only scripts/index-transcripts.ts
 */
import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { VttTextService } from '../src/shared/vtt/vtt-text.service';
import { TranscriptChunkingService } from '../src/modules/ai-chat/services/transcript-chunking.service';

const BATCH = 25;

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitArg = args.indexOf('--limit');
  const limit = limitArg >= 0 ? parseInt(args[limitArg + 1] ?? '', 10) || 0 : 0;

  // Só Prisma + os dois services: subir o AppModule inteiro exigiria todos os
  // segredos da API para uma tarefa que só lê o CDN e grava uma tabela.
  const prisma = new PrismaClient() as unknown as PrismaService;
  const chunking = new TranscriptChunkingService(prisma, new VttTextService(prisma));

  try {
    if (dryRun) {
      const [hls, done] = await Promise.all([
        prisma.video.count({
          where: {
            deletedAt: null,
            OR: [{ hlsUrl: { not: null } }, { externalUrl: { contains: '.m3u8' } }],
          },
        }),
        prisma.transcriptEmbedding.groupBy({ by: ['videoId'] }),
      ]);
      console.log(`aulas com legenda: ${hls}; já com trechos: ${done.length}`);
      return;
    }

    let processed = 0;
    const failed = new Set<string>();
    for (;;) {
      const left = limit ? limit - processed - failed.size : BATCH;
      if (left <= 0) break;
      const r = await chunking.processAllTranscripts(Math.min(BATCH, left), failed);
      processed += r.processed;
      r.failed.forEach((id) => failed.add(id));
      const remaining = r.total - r.processed - r.failed.length;
      console.log(`ok=${processed} falhas=${failed.size} faltam=${remaining}`);
      if (remaining <= 0) break;
    }

    console.log(`fim: ${processed} aulas com trechos gravados; ${failed.size} sem legenda utilizável`);
    if (failed.size) console.log([...failed].join('\n'));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
