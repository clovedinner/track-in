-- Performance indexes for hot tracking, reporting, and delivery queries.
-- For live databases with large tables, apply these with CREATE INDEX CONCURRENTLY IF NOT EXISTS
-- outside a transaction, then mark this migration applied with `prisma migrate resolve --applied`.

CREATE INDEX IF NOT EXISTS "clicks_clicked_at_idx" ON "clicks"("clicked_at" DESC);
CREATE INDEX IF NOT EXISTS "clicks_campaign_clicked_at_id_idx" ON "clicks"("campaign_id", "clicked_at" DESC, "id" DESC);
CREATE INDEX IF NOT EXISTS "conversions_click_occurred_at_idx" ON "conversions"("click_record_id", "occurred_at" DESC);
CREATE INDEX IF NOT EXISTS "outbound_postbacks_created_at_idx" ON "outbound_postbacks"("created_at" DESC);
CREATE INDEX IF NOT EXISTS "outbound_postbacks_status_updated_at_idx" ON "outbound_postbacks"("status", "updated_at" DESC);
