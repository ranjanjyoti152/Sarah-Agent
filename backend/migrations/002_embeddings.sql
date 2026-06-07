-- Migrate episodic_memory.embedding from the old 384-dim hash vectors to
-- 768-dim Google Gemini embeddings (gemini-embedding-001, output_dimensionality=768).
--
-- The old hash-bag embeddings carry no semantic meaning and are dimensionally
-- incompatible, so we drop and recreate the column. This block is idempotent:
-- it only fires while the column is not already vector(768), and the index is
-- recreated with IF NOT EXISTS.

DO $$
DECLARE
    coltype text;
BEGIN
    SELECT format_type(a.atttypid, a.atttypmod)
      INTO coltype
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
     WHERE c.relname = 'episodic_memory'
       AND a.attname = 'embedding'
       AND a.attnum > 0
       AND NOT a.attisdropped;

    IF coltype IS DISTINCT FROM 'vector(768)' THEN
        DROP INDEX IF EXISTS episodic_memory_embedding_idx;
        ALTER TABLE episodic_memory DROP COLUMN IF EXISTS embedding;
        -- Nullable: a failed embedding call must not block saving the memory row.
        ALTER TABLE episodic_memory ADD COLUMN embedding vector(768);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS episodic_memory_embedding_idx
    ON episodic_memory USING hnsw (embedding vector_cosine_ops);
