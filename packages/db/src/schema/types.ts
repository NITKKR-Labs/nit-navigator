import { customType } from "drizzle-orm/pg-core";

/** Postgres tsvector, used for generated full-text search columns. */
export const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

/** Case-insensitive text (requires the citext extension). */
export const citext = customType<{ data: string }>({
  dataType() {
    return "citext";
  },
});

/** Embedding dimension. Change it here and regenerate migrations if you switch embedding models. */
export const EMBEDDING_DIM = 768;
