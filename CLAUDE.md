# Projeto Cirurgião — Contexto do Agent Team

## O que é
SaaS de educação em cirurgia veterinária. Monorepo manual (sem workspaces; scripts na raiz só fazem `cd`) com quatro componentes que sobem em serviços separados.

## Stack & deploy

| Componente | Stack | Deploy |
|---|---|---|
| `backend-api/` | NestJS 10 + Prisma 5 + PostgreSQL (Cloud SQL) + Vertex AI | Cloud Run `southamerica-east1` |
| `frontend-web/` | Next.js 15 + React 19 + shadcn/ui + Tailwind v4 | **Vercel** (canônico; Firebase Hosting é legado/redirect — ver `frontend-web/docs/DEPLOY.md §0`) |
| `mobile-app/` | Expo SDK 54 + React Native 0.81 + Expo Router v6 + NativeWind v5 | EAS |
| `video-pipeline/cloud-run/` | Python + FFmpeg/NVENC + Faster-Whisper (GPU L4) | Cloud Run `europe-west1` |
| `cloudflare-workers/` | `r2-browser` (admin file mgmt + índice KV) e `video-processor-trigger` (Queue consumer) | Cloudflare Workers |

Auth: JWT (access 15min / refresh 7d) + Firebase ID token. Estado em Zustand + persist nos dois frontends.

## Arquitetura que o agent precisa saber

- **Layout web oficial:** `(dashboard)/`. (O redesign Coursera-like `(platform)/` e as rotas duplicadas tipo `/admin/courses-new` já foram removidos — não recriar.)
- **As 3 dimensões de um Video** — não confundir:
  - **R2 prefix** — físico, imutável. `s3-projeto-cirurgiao/videos/<path>/<basename>/playlist.m3u8`. R2 é object-store flat; não existe "mover pasta".
  - **MediaFolder** — catálogo lógico, mutável (`Video.folderId`). Toda reorganização vive aqui no DB, nunca no R2.
  - **Module placement** — pedagógico, a sequência de aulas que o aluno vê.
- **Submódulos:** `Module.parentModuleId`, self-relation, **1 nível só** (validado em service, sem constraint SQL). Order scoped por `(courseId, order)` na raiz e `(parentModuleId, order)` no filho.
- **Reuso de aula entre módulos:** `@@unique([r2Basename, moduleId])` (composto). A mesma aula R2 pode ser registrada em N módulos = N Videos com mesmo `r2Basename`. **Quiz, Materials, Captions e Progresso do aluno são por-Video**, não por-source — cada placement é independente.
- **Pipeline de vídeo:** roda no serviço `video-processor` (Cloud Run GPU, `europe-west1`), código em `video-pipeline/cloud-run/server.py`. FFmpeg + NVENC → HLS multi-bitrate; Whisper L4 → VTT pt-BR; upload R2. Disparado pelo Worker `video-processor-trigger` (eventos R2 → Queue → dispatch fire-and-forget). Cap de largura NVENC = 4096px (sources >4K passam por mezzanine CPU). O agent pode mexer aqui — não é mais externo.
- **Players já adaptados** pro R2 HLS: web `hls-video-player.tsx`, mobile `expo-video` em `VideoPlayer.tsx`.
- **Quiz mobile em Rive (PR #71, 18/10/2026), atrás do toggle `EXPO_PUBLIC_QUIZ_RIVE=1`** — ligado só no profile `preview` do `eas.json`; `production` ainda usa o quiz antigo (QuestionCard + GelpiCelebrateModal em WebView), **não apagar a UI antiga** enquanto o toggle não for pra produção e a camada TalkBack (branch local `feat/quiz-rive-talkback`) não entrar. `QuizPlayer.tsx` continua dono da lógica e em `riveMode` renderiza `quiz/rive/QuizRiveView.tsx`; o contrato é `quiz/rive/quiz-view-model.ts` e tem que bater com os nomes gerados por `mobile-app/rive/quiz/gen-scene.mjs` (`scene.rml` é gerado, não editar). Deps nativas fixas (`@rive-app/react-native@0.5.5`, `react-native-nitro-modules@0.35.10`): mudança = build EAS novo, não sai por OTA. **iOS roda o backend legado do pacote (`USE_RIVE_LEGACY=1` no env de todos os profiles do `eas.json`, lido pelo podspec no `pod install`)** — no backend novo os triggers param de chegar ao app depois de alguns toques (19/10/2026); o legado exige a camada `Pump` em loop da cena (senão só redesenha no toque seguinte) e não tem semantics, então iOS e Android com leitor de tela caem na UI antiga. Detalhes e pegadinhas: `docs/HANDOFF-2026-10-18-quiz-rive.md`.
- **5 fontes em `Video.videoSource`:** `cloudflare`, `youtube`, `vimeo`, `external`, `r2_hls`. Cloudflare Stream = legado em descontinuação (manter válido até migração R2 100%); `r2_hls` = destino final.
  - Legendas: fluxo Cloudflare gera via `CloudflareStreamService.generateCaptions()` → VTT em R2. Fluxo R2 já vem pronto do pipeline (`subtitles_pt.vtt` + `subtitles.m3u8` no master playlist).

## Convenções de código
- **Backend:** TypeScript, NestJS modules por domínio. Schema Prisma em `backend-api/prisma/schema.prisma`. `strictNullChecks: true` (já ligado); `noImplicitAny: false` e `strictBindCallApply: false` ainda relaxados.
- **Web:** App Router, `'use client'` no que precisa. Services em `src/lib/api/*.service.ts` (axios, **não** TanStack Query). Auth store oficial: `src/lib/stores/auth-store.ts`.
- **Mobile:** Expo Router file-based. Componentes em `mobile-app/src/components/`, services em `mobile-app/src/services/api/`.
- **Progresso de curso:** helper compartilhado `frontend-web/src/lib/course-progress.ts` espelha `mobile-app/src/lib/course-progress.ts`. Web e mobile usam `weightedPercentage` pras barras e binary (`progressPercentage`) pra "X/Y aulas" e filtro de "concluído".

## 🔴 Gotchas operacionais (ignore = quebra deploy/processo)
- **Vercel Hobby trava deploy por autoria.** Commitar como `xoiurp <102543650+xoiurp@users.noreply.github.com>` (`git commit --author=...`) e mergear PR com `gh pr merge --rebase` (não squash, que sobrescreve autoria). Sem isso o build do frontend não dispara.
- **`.easignore` da raiz desliga TODOS os `.gitignore` no empacotamento do EAS.** O `eas-cli` lê o da **raiz do repo**, não o de `mobile-app/`. Tudo que o `.gitignore` protegia sobe pros servidores da Expo a menos que esteja repetido lá, e como `!mobile-app/**` re-inclui o que veio antes, **re-exclusões de arquivo sensível têm que vir depois dessa linha**. Validar sem gastar build minutes: `eas build:inspect --platform android --stage archive`. (Vazamento de 04/08/2026 por isso: ver handoff.)
- **Registro público de conta está DESATIVADO no console Firebase** (acesso é por convite/Admin SDK). Reativar exige antes o fix de `firebaseUid @unique` no guard — hoje a identidade é vinculada só por e-mail (`firebase-auth.guard.ts:44-56`), e reabrir sem o fix permite takeover de conta, inclusive ADMIN. Detalhe no handoff §5.3.
- **Domínios web:** `app.projetocirurgiao.app` (canônico) **e** `www.projetocirurgiao.app` servem o app; apex faz 307 → `www`. Os alunos vinham usando `www` — não assumir que só o canônico está em uso.
- **`video-pipeline/` está no `.gitignore` raiz.** Arquivos desse dir só entram com `git add -f`. (Débito de processo conhecido — idealmente mover o código rastreado pra fora ou remover a regra.)
- **Prisma:** rodar `npx prisma generate` após qualquer mudança de schema. Migrations aplicam sozinhas no cold start do backend (`prisma migrate deploy` na CMD do Dockerfile + Cloud Run Job `cirurgiao-api-migrator`).
- **Vídeo do CDN só toca com token.** `cdn.projetocirurgiao.app/videos/*` passa pelo Worker `cloudflare-workers/video-gate` que exige `?t=` assinado pelo backend (`VideoTokenService`, segredo `VIDEO_TOKEN_SECRET` igual nos dois lados e no `r2-browser`). `ENFORCE=0` no `wrangler.toml` = só loga (fica assim até os apps das lojas mandarem token). Nunca montar URL de aula no cliente: sempre a `playback.playbackUrl` do `GET /videos/:id`. Dispositivos por conta (`X-Device-Id`, 401 `DEVICE_REVOKED`): `docs/HANDOFF-2026-10-19-anti-compartilhamento.md`.
- **OTA do app (`expo-updates`, runtime = versão do `app.json`).** Só troca JS/assets e só chega a quem tem um build de loja que já inclui o `expo-updates` (os de 03/12/2026 não incluem). `eas update` **não lê o `env` do `eas.json`**: passar `EXPO_PUBLIC_API_URL` (e `EXPO_PUBLIC_QUIZ_RIVE=1` só no canal `preview`) na linha de comando, senão o bundle sai sem a URL da API. Publicar: `eas update --channel production --message "..."` a partir da `main` limpa. Mudança nativa (lib, permissão, plugin) = subir a versão e build de loja, nunca OTA.
- **Reorder de listas** (Module/Video/Course): sempre dentro de `prisma.$transaction`, com offset gigante temporário (`-1_000_000_000`) na fase 1. Partial unique indexes `WHERE deletedAt IS NULL` evitam soft-deletes ocupando slot.

## Regras pros teammates
1. **Nunca commitar segredos.** Credencial hardcoded → flaguear e não commitar. (Connection strings, senhas de banco e webhook secrets ficam nos handoffs, nunca aqui.)
2. **Não mexer na branch `feat/mobile-juice-lab`** — segue em desenvolvimento paralelo.
3. **Não mexer no worktree dos outros.** Cada track tem seu próprio diretório.
4. **Antes de mudar contrato de API**, avisar o time.
5. **Commits pequenos e descritivos:** `feat(área): descrição`, `fix(área): …`, `chore(área): …`.
6. **Console.log:** remover ou converter pra logger dedicado antes de marcar tarefa como pronta.
7. **Credenciais:** já estão no Secret Manager (verificado 2026-08-12). Segredo novo entra como secret ref, nunca como env var plaintext. E ao adicionar arquivo de credencial no `backend-api/`, repetir a regra **nos dois** ignore-files — `.dockerignore` (imagem) **e** `.gcloudignore` (tarball do Cloud Build); cobrir só um deixa a chave em repouso no bucket de staging.
8. **Plan mode antes de mudança estrutural:** alteração em `prisma/schema.prisma`, contrato de API ou fluxo de auth começa em plan mode (Shift+Tab). Complementa a regra 4.

## Comandos frequentes
```bash
# Backend local
cd backend-api && docker-compose up -d && npm run start:dev

# Prisma
cd backend-api && npx prisma migrate dev && npx prisma generate

# Web
cd frontend-web && npm run dev

# Mobile
cd mobile-app && npm start

# Video pipeline (testes de encode)
cd video-pipeline/cloud-run && python -m pytest test_encode_fallback.py
```

## Débito técnico consciente
- `noImplicitAny: false` / `strictBindCallApply: false` no backend — relaxados (strictNullChecks já está ligado).
- `KnowledgeChunk.embedding` em JSON (alvo: pgvector, track backend).
- Rotação dos segredos do Secret Manager (risco aceito): ver `docs/TECH-DEBT.md`. Os 9 segredos já são secret refs, verificado 2026-08-12 (`HANDOFF-2026-08-11`, finding A7).
- Sem CI/CD de backend (deploy manual via PowerShell; idealmente GitHub Actions + Cloud Build em push pra `main`).
- Cobertura de testes baixa — meta do sprint é cobertura mínima por camada, não 100%. (Já existe `video-pipeline/cloud-run/test_encode_fallback.py`.)

---
## Documentos de entrada (atualizar a cada handoff)
- **Handoff de transferência** → `docs/HANDOFF-2026-09-15-transferencia.md`: estado verificado, contas e acessos, rotação de segredos, arquitetura, deploy, operação, pendências priorizadas.
- Anti-compartilhamento (vídeo assinado + dispositivos, 19/10): `docs/HANDOFF-2026-10-19-anti-compartilhamento.md`.
- Última feature (vitrines, adendos até 08/09): `docs/HANDOFF-2026-08-14-vitrines.md`.
- Review pré-live: `docs/HANDOFF-2026-08-11-pre-live-execucao.md`.
- Design das vitrines: `docs/plans/2026-08-12-vitrines-controle-acesso-design.md`.

*Histórico de sessões em `docs/HANDOFF-*.md`. Backup da versão anterior deste arquivo: `docs/CLAUDE-2026-05-04.md.bak`.*
