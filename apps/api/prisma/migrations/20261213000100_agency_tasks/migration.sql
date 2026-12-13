ALTER TYPE "OperatorRole" ADD VALUE 'instansi';

CREATE TABLE "agency_accounts" (
  "operator_id" UUID PRIMARY KEY REFERENCES "operators"("id") ON DELETE CASCADE,
  "agency_id" TEXT NOT NULL REFERENCES "agencies"("id") ON DELETE RESTRICT
);
CREATE INDEX "agency_accounts_agency_id_idx" ON "agency_accounts"("agency_id");

CREATE TABLE "agency_tasks" (
  "recommendation_id" TEXT NOT NULL REFERENCES "assignments"("recommendation_id") ON DELETE CASCADE,
  "version" INTEGER NOT NULL,
  "agency_id" TEXT NOT NULL REFERENCES "agencies"("id") ON DELETE RESTRICT,
  "status" TEXT NOT NULL CHECK ("status" IN ('accepted','returned','in_progress','completed')),
  "note" TEXT NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("recommendation_id","version","agency_id")
);
CREATE INDEX "agency_tasks_agency_id_status_idx" ON "agency_tasks"("agency_id","status");
