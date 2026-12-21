-- Search indexes the ORM schema can't express (expression and trigram GIN indexes).
CREATE INDEX IF NOT EXISTS "messages_body_fts_idx" ON "messages" USING gin (to_tsvector('english', "body"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notices_fts_idx" ON "notices" USING gin (to_tsvector('english', "title" || ' ' || "body"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listings_fts_idx" ON "listings" USING gin (to_tsvector('english', "title" || ' ' || "description"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_name_trgm_idx" ON "users" USING gin ("name" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "materials_title_trgm_idx" ON "course_materials" USING gin ("title" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "rooms_code_trgm_idx" ON "rooms" USING gin ("code" gin_trgm_ops);
--> statement-breakpoint

-- Row-level security on student-owned sensitive records.
-- A row is visible when its owner is app.user_id, or when app.bypass_rls is 'on'
-- (set only after the API's policy layer has authorised a staff action, or by the worker).
-- The API connects as a non-owner role, so these policies always apply to it.
CREATE OR REPLACE FUNCTION app_rls_allows(owner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true), 'off') = 'on'
      OR owner = nullif(current_setting('app.user_id', true), '')::uuid
$$;
--> statement-breakpoint
ALTER TABLE "marks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "marks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "marks_owner" ON "marks" USING (app_rls_allows("student_id")) WITH CHECK (app_rls_allows("student_id"));
--> statement-breakpoint
ALTER TABLE "grade_publications" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "grade_publications" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "grades_owner" ON "grade_publications" USING (app_rls_allows("student_id")) WITH CHECK (app_rls_allows("student_id"));
--> statement-breakpoint
ALTER TABLE "attendance_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "attendance_records" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "attendance_owner" ON "attendance_records" USING (app_rls_allows("student_id")) WITH CHECK (app_rls_allows("student_id"));
--> statement-breakpoint
ALTER TABLE "academic_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "academic_records" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "records_owner" ON "academic_records" USING (app_rls_allows("student_id")) WITH CHECK (app_rls_allows("student_id"));
--> statement-breakpoint
ALTER TABLE "requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "requests" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "requests_owner" ON "requests" USING (app_rls_allows("requester_id")) WITH CHECK (app_rls_allows("requester_id"));
--> statement-breakpoint
ALTER TABLE "issued_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "issued_documents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "documents_owner" ON "issued_documents" USING (app_rls_allows("holder_id")) WITH CHECK (app_rls_allows("holder_id"));
