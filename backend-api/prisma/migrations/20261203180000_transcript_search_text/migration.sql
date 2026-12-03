-- Texto do trecho normalizado (sem acento, maiúsculas e pontuação) para a busca do catálogo.
ALTER TABLE "transcript_embeddings" ADD COLUMN "searchText" TEXT;
