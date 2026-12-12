-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "VulnerabilityCategory" AS ENUM ('general', 'elderly', 'disability', 'pregnant');

-- CreateEnum
CREATE TYPE "EmergencyReportedStatus" AS ENUM ('need_help', 'evacuating', 'safe');

-- CreateEnum
CREATE TYPE "EmergencyMobilityState" AS ENUM ('stationary', 'moving_away', 'auto_exited_zone');

-- CreateEnum
CREATE TYPE "CircleMemberRole" AS ENUM ('admin', 'member');

-- CreateEnum
CREATE TYPE "JoinRequestType" AS ENUM ('new', 'device_change');

-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'expired');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('gps', 'pin', 'with_member');

-- CreateEnum
CREATE TYPE "OperatorRole" AS ENUM ('admin', 'operator');

-- CreateEnum
CREATE TYPE "RecommendationCategory" AS ENUM ('VAR', 'VEN', 'GERAKAN_TANAH', 'GEMPA_BUMI');

-- CreateEnum
CREATE TYPE "WorkPriority" AS ENUM ('Kritis', 'Tinggi', 'Sedang', 'Rendah');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('proposed', 'approved', 'needs_review');

-- CreateEnum
CREATE TYPE "AssignmentOrigin" AS ENUM ('llm', 'rules', 'operator');

-- CreateTable
CREATE TABLE "magma_auth" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "token" TEXT,
    "expired_at" TIMESTAMP(3),
    "last_login_at" TIMESTAMP(3),
    "login_blocked_until" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "magma_auth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_state" (
    "job" TEXT NOT NULL,
    "last_success_at" TIMESTAMP(3),
    "last_attempt_at" TIMESTAMP(3),
    "consecutive_fails" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "not_before" TIMESTAMP(3),

    CONSTRAINT "sync_state_pkey" PRIMARY KEY ("job")
);

-- CreateTable
CREATE TABLE "volcanoes" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_norm" TEXT NOT NULL,
    "regency" TEXT,
    "province" TEXT,
    "nearest_city" TEXT,
    "elevation_m" DOUBLE PRECISION,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "status_level" INTEGER NOT NULL,
    "status_label" TEXT NOT NULL,
    "status_since" DATE,
    "status_tz" TEXT,
    "has_vona" BOOLEAN NOT NULL DEFAULT false,
    "smithsonian_id" INTEGER,
    "fetched_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "volcanoes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "volcano_recommendations" (
    "volcano_code" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "source_ref" TEXT NOT NULL,
    "published_at" TIMESTAMP(3) NOT NULL,
    "recommendation" TEXT NOT NULL,
    "extracted" JSONB,
    "extraction_status" TEXT NOT NULL DEFAULT 'pending',
    "fetched_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "volcano_recommendations_pkey" PRIMARY KEY ("volcano_code","source")
);

-- CreateTable
CREATE TABLE "geohazard_cache" (
    "grid_key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetched_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "geohazard_cache_pkey" PRIMARY KEY ("grid_key")
);

-- CreateTable
CREATE TABLE "magma_events_seen" (
    "source" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "magma_events_seen_pkey" PRIMARY KEY ("source","ref")
);

-- CreateTable
CREATE TABLE "citizen_devices" (
    "id" UUID NOT NULL,
    "public_tag" TEXT NOT NULL,
    "session_token_hash" BYTEA NOT NULL,
    "vulnerability" "VulnerabilityCategory" NOT NULL DEFAULT 'general',
    "consent_given_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "push_endpoint" TEXT,
    "push_p256dh" TEXT,
    "push_auth" TEXT,
    "nearest_volcano_code" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracy_m" DOUBLE PRECISION,
    "distance_km" DOUBLE PRECISION,
    "bearing_deg" DOUBLE PRECISION,
    "sector_name" TEXT,
    "inside_primary_zone" BOOLEAN NOT NULL DEFAULT false,
    "in_sector_warning" BOOLEAN NOT NULL DEFAULT false,
    "grid_key" TEXT,
    "location_updated_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "citizen_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citizen_emergency_states" (
    "device_id" UUID NOT NULL,
    "volcano_code" TEXT NOT NULL,
    "incident_ref" TEXT NOT NULL,
    "reported_status" "EmergencyReportedStatus" NOT NULL,
    "reported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "anchor_lat" DOUBLE PRECISION,
    "anchor_lng" DOUBLE PRECISION,
    "anchor_distance_km" DOUBLE PRECISION,
    "mobility_state" "EmergencyMobilityState" NOT NULL DEFAULT 'stationary',
    "displacement_m" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reconfirmed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "citizen_emergency_states_pkey" PRIMARY KEY ("device_id")
);

-- CreateTable
CREATE TABLE "evacuation_drills" (
    "id" UUID NOT NULL,
    "volcano_code" TEXT NOT NULL,
    "triggered_by" UUID NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "stopped_at" TIMESTAMP(3),

    CONSTRAINT "evacuation_drills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "circles" (
    "id" UUID NOT NULL,
    "code" CHAR(6) NOT NULL,
    "name" TEXT NOT NULL,
    "emergency_until" TIMESTAMP(3),
    "emergency_volcano_code" TEXT,
    "emergency_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "circles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "members" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "nickname" TEXT NOT NULL,
    "nickname_norm" TEXT NOT NULL,
    "role" "CircleMemberRole" NOT NULL DEFAULT 'member',
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "join_requests" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "nickname" TEXT NOT NULL,
    "nickname_norm" TEXT NOT NULL,
    "type" "JoinRequestType" NOT NULL,
    "target_member_id" UUID,
    "verification_code" CHAR(2) NOT NULL,
    "device_label" TEXT,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'pending',
    "decided_by" UUID,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "circle_sessions" (
    "id" UUID NOT NULL,
    "token_hash" BYTEA NOT NULL,
    "member_id" UUID,
    "join_request_id" UUID,
    "device_label" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "circle_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_pins" (
    "id" UUID NOT NULL,
    "circle_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fixed_pins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "last_locations" (
    "member_id" UUID NOT NULL,
    "source" "LocationSource" NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracy_m" DOUBLE PRECISION,
    "pin_id" UUID,
    "with_member_id" UUID,
    "reported_by" UUID,
    "recorded_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "last_locations_pkey" PRIMARY KEY ("member_id")
);

-- CreateTable
CREATE TABLE "location_history" (
    "id" BIGSERIAL NOT NULL,
    "circle_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "source" "LocationSource" NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracy_m" DOUBLE PRECISION,
    "recorded_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "location_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_statuses" (
    "member_id" UUID NOT NULL,
    "status" "EmergencyReportedStatus" NOT NULL,
    "reported_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "safety_statuses_pkey" PRIMARY KEY ("member_id")
);

-- CreateTable
CREATE TABLE "operators" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "OperatorRole" NOT NULL DEFAULT 'operator',
    "disabled_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operator_sessions" (
    "token_hash" BYTEA NOT NULL,
    "operator_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "operator_sessions_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "agencies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "division" TEXT,
    "keywords" JSONB NOT NULL,
    "region_focus" TEXT,
    "max_capacity" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" TEXT NOT NULL,
    "category" "RecommendationCategory" NOT NULL,
    "source_ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "province" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "official_status" TEXT NOT NULL,
    "official_status_since" TEXT,
    "volcano_code" TEXT,
    "magnitude" DOUBLE PRECISION,
    "depth_km" DOUBLE PRECISION,
    "tsunami_potential" BOOLEAN,
    "published_at" TIMESTAMP(3) NOT NULL,
    "published_tz" TEXT,
    "reporter" TEXT,
    "recommendation_text" TEXT NOT NULL,
    "recommendation_points" JSONB NOT NULL,
    "source_url" TEXT,
    "priority" "WorkPriority" NOT NULL,
    "content_hash" TEXT NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT true,
    "fetched_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "recommendation_id" TEXT NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'proposed',
    "origin" "AssignmentOrigin" NOT NULL,
    "model" TEXT,
    "based_on_hash" TEXT NOT NULL,
    "primary_agency_id" TEXT NOT NULL,
    "support_agency_ids" JSONB NOT NULL,
    "priority" "WorkPriority" NOT NULL,
    "sla_target" TEXT NOT NULL,
    "point_owners" JSONB NOT NULL,
    "extra_actions" JSONB NOT NULL DEFAULT '[]',
    "reason" TEXT,
    "note" TEXT,
    "approved_snapshot" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "approved_by" UUID,
    "approved_at" TIMESTAMP(3),
    "updated_by" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("recommendation_id")
);

-- CreateTable
CREATE TABLE "proposal_queue" (
    "recommendation_id" TEXT NOT NULL,
    "include_approved" BOOLEAN NOT NULL DEFAULT false,
    "requested_by" UUID,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proposal_queue_pkey" PRIMARY KEY ("recommendation_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operator_id" UUID,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "detail" JSONB,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "llm_usage" (
    "day" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "llm_usage_pkey" PRIMARY KEY ("day","provider")
);

-- CreateIndex
CREATE INDEX "volcanoes_status_level_idx" ON "volcanoes"("status_level");

-- CreateIndex
CREATE INDEX "volcanoes_name_norm_idx" ON "volcanoes"("name_norm");

-- CreateIndex
CREATE INDEX "geohazard_cache_fetched_at_idx" ON "geohazard_cache"("fetched_at");

-- CreateIndex
CREATE UNIQUE INDEX "citizen_devices_session_token_hash_key" ON "citizen_devices"("session_token_hash");

-- CreateIndex
CREATE INDEX "citizen_devices_nearest_volcano_code_location_updated_at_idx" ON "citizen_devices"("nearest_volcano_code", "location_updated_at");

-- CreateIndex
CREATE INDEX "citizen_emergency_states_volcano_code_incident_ref_idx" ON "citizen_emergency_states"("volcano_code", "incident_ref");

-- CreateIndex
CREATE INDEX "evacuation_drills_volcano_code_expires_at_idx" ON "evacuation_drills"("volcano_code", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "circles_code_key" ON "circles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "members_circle_id_nickname_norm_key" ON "members"("circle_id", "nickname_norm");

-- CreateIndex
CREATE INDEX "join_requests_circle_id_status_idx" ON "join_requests"("circle_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "circle_sessions_token_hash_key" ON "circle_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "circle_sessions_member_id_idx" ON "circle_sessions"("member_id");

-- CreateIndex
CREATE INDEX "fixed_pins_circle_id_idx" ON "fixed_pins"("circle_id");

-- CreateIndex
CREATE INDEX "location_history_recorded_at_idx" ON "location_history"("recorded_at");

-- CreateIndex
CREATE INDEX "location_history_member_id_recorded_at_idx" ON "location_history"("member_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "operators_username_key" ON "operators"("username");

-- CreateIndex
CREATE INDEX "operator_sessions_operator_id_idx" ON "operator_sessions"("operator_id");

-- CreateIndex
CREATE UNIQUE INDEX "agencies_name_key" ON "agencies"("name");

-- CreateIndex
CREATE INDEX "recommendations_is_current_priority_published_at_idx" ON "recommendations"("is_current", "priority", "published_at");

-- CreateIndex
CREATE INDEX "recommendations_category_is_current_idx" ON "recommendations"("category", "is_current");

-- CreateIndex
CREATE INDEX "assignments_status_idx" ON "assignments"("status");

-- CreateIndex
CREATE INDEX "assignments_primary_agency_id_idx" ON "assignments"("primary_agency_id");

-- CreateIndex
CREATE INDEX "audit_logs_target_at_idx" ON "audit_logs"("target", "at");

-- AddForeignKey
ALTER TABLE "volcano_recommendations" ADD CONSTRAINT "volcano_recommendations_volcano_code_fkey" FOREIGN KEY ("volcano_code") REFERENCES "volcanoes"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_emergency_states" ADD CONSTRAINT "citizen_emergency_states_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "citizen_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evacuation_drills" ADD CONSTRAINT "evacuation_drills_volcano_code_fkey" FOREIGN KEY ("volcano_code") REFERENCES "volcanoes"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evacuation_drills" ADD CONSTRAINT "evacuation_drills_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "operators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "members" ADD CONSTRAINT "members_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_target_member_id_fkey" FOREIGN KEY ("target_member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_sessions" ADD CONSTRAINT "circle_sessions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "circle_sessions" ADD CONSTRAINT "circle_sessions_join_request_id_fkey" FOREIGN KEY ("join_request_id") REFERENCES "join_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_pins" ADD CONSTRAINT "fixed_pins_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_pins" ADD CONSTRAINT "fixed_pins_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "last_locations" ADD CONSTRAINT "last_locations_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "last_locations" ADD CONSTRAINT "last_locations_pin_id_fkey" FOREIGN KEY ("pin_id") REFERENCES "fixed_pins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "last_locations" ADD CONSTRAINT "last_locations_with_member_id_fkey" FOREIGN KEY ("with_member_id") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "last_locations" ADD CONSTRAINT "last_locations_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_statuses" ADD CONSTRAINT "safety_statuses_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_statuses" ADD CONSTRAINT "safety_statuses_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_sessions" ADD CONSTRAINT "operator_sessions_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_primary_agency_id_fkey" FOREIGN KEY ("primary_agency_id") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_queue" ADD CONSTRAINT "proposal_queue_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_queue" ADD CONSTRAINT "proposal_queue_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

