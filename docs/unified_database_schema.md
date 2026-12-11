# Kontrak Skema Database Terpadu (`schema.prisma`)

**Aplikasi:** **VULKAS** · **ORM:** Prisma (`postgresql` — Neon / PostgreSQL 16+)  
**Tujuan:** Menyatukan seluruh tabel dari **4 pilar fitur** + **Shared MAGMA Auth & Cache** ke dalam satu skema bebas konflik sehingga 4 anggota tim (dan AI Coding Agent di branch `feat/*` masing-masing) tidak saling menimpa `apps/api/prisma/schema.prisma`.

---

## 1. Aturan Penggunaan Skema bagi Agent

1. Skema ini dikunci dan dimigrasikan pada task **`SETUP-05`**.
2. Selama mengerjakan branch fitur paralel (**Fase 2**), agent **dilarang mengubah atau menghapus kolom yang sudah ada** tanpa koordinasi ke branch `dev`. Penambahan indeks atau kolom opsional baru harus didiskusikan terlebih dahulu.
3. Token rahasia (`MagmaAuth.token`) dan hash sesi (`*Session.tokenHash`, `CitizenDevice.sessionTokenHash`) **dilarang pernah dicatat ke `console.log` atau dikembalikan ke respons API**.

---

## 2. Rancangan Utuh `apps/api/prisma/schema.prisma`

```prisma
generator client {
  provider      = "prisma-client-js"
  binaryTargets = ["native", "debian-openssl-3.0.x"]
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

// ============================================================================
// A. SHARED MAGMA AUTH, CACHE, & SYNC STATE (Dipakai Seluruh 4 Pilar)
// ============================================================================

model MagmaAuth {
  id                 Int       @id @default(1) // Hanya boleh 1 baris (id = 1)
  token              String?   @db.Text
  expiredAt          DateTime? @map("expired_at")
  lastLoginAt        DateTime? @map("last_login_at")
  loginBlockedUntil  DateTime? @map("login_blocked_until")
  updatedAt          DateTime  @updatedAt @map("updated_at")

  @@map("magma_auth")
}

model SyncState {
  job              String    @id // 'volcano_list','status_date','var','ven','vona','ground_movement','earthquake'
  lastSuccessAt    DateTime? @map("last_success_at")
  lastAttemptAt    DateTime? @map("last_attempt_at")
  consecutiveFails Int       @default(0) @map("consecutive_fails")
  lastError        String?   @map("last_error")
  notBefore        DateTime? @map("not_before") // Dari header Retry-After

  @@map("sync_state")
}

model Volcano {
  code          String    @id // ga_code (mis. 'SMR', 'MER', 'KRA')
  name          String    // ga_nama_gapi
  nameNorm      String    @map("name_norm")
  regency       String?   // ga_kab_gapi
  province      String?   // ga_prov_gapi
  nearestCity   String?   @map("nearest_city")
  elevationM    Float?    @map("elevation_m")
  lat           Float
  lng           Float
  statusLevel   Int       @map("status_level") // Resmi 1..4 (JANGAN pernah diubah oleh Drill!)
  statusLabel   String    @map("status_label") // 'Level I (Normal)'..'Level IV (Awas)'
  statusSince   DateTime? @map("status_since") @db.Date
  statusTz      String?   @map("status_tz")
  hasVona       Boolean   @default(false) @map("has_vona")
  smithsonianId Int?      @map("smithsonian_id")
  fetchedAt     DateTime  @map("fetched_at")

  recommendations VolcanoRecommendation[]
  drills          EvacuationDrill[]

  @@index([statusLevel])
  @@index([nameNorm])
  @@map("volcanoes")
}

model VolcanoRecommendation {
  volcanoCode      String   @map("volcano_code")
  source           String   // 'VAR' | 'VEN'
  sourceRef        String   @map("source_ref") // VAR: noticenumber, VEN: uuid
  publishedAt      DateTime @map("published_at")
  recommendation   String   @db.Text // Teks original MAGMA utuh tanpa diubah
  extracted        Json?    // { zones: [...], main_radius_km, max_extent_km, hazards: [...], checklist: [...] }
  extractionStatus String   @default("pending") @map("extraction_status") // 'pending'|'ok'|'heuristic'|'failed'
  fetchedAt        DateTime @map("fetched_at")

  volcano Volcano @relation(fields: [volcanoCode], references: [code], onDelete: Cascade)

  @@id([volcanoCode, source])
  @@map("volcano_recommendations")
}

model GeohazardCache {
  gridKey   String   @id @map("grid_key") // ~220m grid: round(lat/0.002)*0.002,round(lng/0.002)*0.002
  payload   Json     // Respons data dari /api/public/geohazard/my-location
  fetchedAt DateTime @map("fetched_at")

  @@index([fetchedAt])
  @@map("geohazard_cache")
}

model MagmaEventSeen {
  source String   // 'VEN' | 'VONA'
  ref    String   // VEN id | VONA uuid
  seenAt DateTime @default(now()) @map("seen_at")

  @@id([source, ref])
  @@map("magma_events_seen")
}

// ============================================================================
// B. PILAR 1 — RADAR EVAKUASI & PERINGATAN DARURAT LEVEL IV
// ============================================================================

enum VulnerabilityCategory {
  general
  elderly
  disability
  pregnant
}

enum EmergencyReportedStatus {
  need_help
  evacuating
  safe
}

enum EmergencyMobilityState {
  stationary
  moving_away
  auto_exited_zone
}

model CitizenDevice {
  id                 String                @id @default(uuid()) @db.Uuid
  publicTag          String                @map("public_tag") // Mis. 'A4F2' untuk tampilan kartu operator
  sessionTokenHash   Bytes                 @unique @map("session_token_hash")
  vulnerability      VulnerabilityCategory @default(general)
  consentGivenAt     DateTime              @default(now()) @map("consent_given_at")
  pushEndpoint       String?               @map("push_endpoint") @db.Text
  pushP256dh         String?               @map("push_p256dh")
  pushAuth           String?               @map("push_auth")
  nearestVolcanoCode String?               @map("nearest_volcano_code") // Diisi bila jarak <= 30 km
  lat                Float?
  lng                Float?
  accuracyM          Float?                @map("accuracy_m")
  distanceKm         Float?                @map("distance_km")
  bearingDeg         Float?                @map("bearing_deg")
  sectorName         String?               @map("sector_name")
  insidePrimaryZone  Boolean               @default(false) @map("inside_primary_zone")
  inSectorWarning    Boolean               @default(false) @map("in_sector_warning")
  gridKey            String?               @map("grid_key")
  locationUpdatedAt  DateTime?             @map("location_updated_at")
  lastSeenAt         DateTime              @default(now()) @map("last_seen_at")
  createdAt          DateTime              @default(now()) @map("created_at")

  emergencyState CitizenEmergencyState?

  @@index([nearestVolcanoCode, locationUpdatedAt])
  @@map("citizen_devices")
}

model CitizenEmergencyState {
  deviceId         String                  @id @map("device_id") @db.Uuid
  volcanoCode      String                  @map("volcano_code")
  incidentRef      String                  @map("incident_ref") // 'LIVE-L4-{code}-{date}' | 'DRILL-{uuid}'
  reportedStatus   EmergencyReportedStatus @map("reported_status")
  reportedAt       DateTime                @default(now()) @map("reported_at")
  anchorLat        Float?                  @map("anchor_lat")
  anchorLng        Float?                  @map("anchor_lng")
  anchorDistanceKm Float?                  @map("anchor_distance_km")
  mobilityState    EmergencyMobilityState  @default(stationary) @map("mobility_state")
  displacementM    Float                   @default(0) @map("displacement_m")
  reconfirmedAt    DateTime                @default(now()) @map("reconfirmed_at")

  device CitizenDevice @relation(fields: [deviceId], references: [id], onDelete: Cascade)

  @@index([volcanoCode, incidentRef])
  @@map("citizen_emergency_states")
}

model EvacuationDrill {
  id          String    @id @default(uuid()) @db.Uuid
  volcanoCode String    @map("volcano_code")
  triggeredBy String    @map("triggered_by") @db.Uuid
  startedAt   DateTime  @default(now()) @map("started_at")
  expiresAt   DateTime  @map("expires_at")
  stoppedAt   DateTime? @map("stopped_at")

  volcano  Volcano  @relation(fields: [volcanoCode], references: [code], onDelete: Cascade)
  operator Operator @relation(fields: [triggeredBy], references: [id], onDelete: Cascade)

  @@index([volcanoCode, expiresAt])
  @@map("evacuation_drills")
}

// ============================================================================
// C. PILAR 2 — LINGKAR AMAN KELUARGA (Privat Antar-Anggota Keluarga)
// ============================================================================

enum CircleMemberRole {
  admin
  member
}

enum JoinRequestType {
  new
  device_change
}

enum JoinRequestStatus {
  pending
  approved
  rejected
  expired
}

enum LocationSource {
  gps
  pin
  with_member
}

model Circle {
  id                   String    @id @default(uuid()) @db.Uuid
  code                 String    @unique @db.Char(6) // Alfabet 32 karakter tanpa I,O,0,1
  name                 String
  emergencyUntil       DateTime? @map("emergency_until")
  emergencyVolcanoCode String?   @map("emergency_volcano_code")
  emergencyReason      String?   @map("emergency_reason")
  createdAt            DateTime  @default(now()) @map("created_at")

  members         Member[]
  joinRequests    JoinRequest[]
  fixedPins       FixedPin[]
  locationHistory LocationHistory[]

  @@map("circles")
}

model Member {
  id           String           @id @default(uuid()) @db.Uuid
  circleId     String           @map("circle_id") @db.Uuid
  nickname     String
  nicknameNorm String           @map("nickname_norm")
  role         CircleMemberRole @default(member)
  lastSeenAt   DateTime         @default(now()) @map("last_seen_at")
  createdAt    DateTime         @default(now()) @map("created_at")

  circle          Circle            @relation(fields: [circleId], references: [id], onDelete: Cascade)
  sessions        CircleSession[]
  lastLocation    LastLocation?     @relation("MemberOwnLocation")
  accompanying    LastLocation[]    @relation("WithMemberRef")
  reportedLocs    LastLocation[]    @relation("LocationReporterRef")
  locationHistory LocationHistory[]
  safetyStatus    SafetyStatus?     @relation("MemberSafety")
  reportedSafety  SafetyStatus[]    @relation("SafetyReporter")
  createdPins     FixedPin[]
  targetedJoins   JoinRequest[]     @relation("TargetMemberJoin")
  decidedJoins    JoinRequest[]     @relation("DecidedByJoin")

  @@unique([circleId, nicknameNorm])
  @@map("members")
}

model JoinRequest {
  id               String            @id @default(uuid()) @db.Uuid
  circleId         String            @map("circle_id") @db.Uuid
  nickname         String
  nicknameNorm     String            @map("nickname_norm")
  type             JoinRequestType
  targetMemberId   String?           @map("target_member_id") @db.Uuid
  verificationCode String            @map("verification_code") @db.Char(2) // '10'..'99'
  deviceLabel      String?           @map("device_label")
  status           JoinRequestStatus @default(pending)
  decidedBy        String?           @map("decided_by") @db.Uuid
  decidedAt        DateTime?         @map("decided_at")
  createdAt        DateTime          @default(now()) @map("created_at")
  expiresAt        DateTime          @map("expires_at")

  circle       Circle          @relation(fields: [circleId], references: [id], onDelete: Cascade)
  targetMember Member?         @relation("TargetMemberJoin", fields: [targetMemberId], references: [id], onDelete: Cascade)
  decider      Member?         @relation("DecidedByJoin", fields: [decidedBy], references: [id], onDelete: SetNull)
  sessions     CircleSession[]

  @@index([circleId, status])
  @@map("join_requests")
}

model CircleSession {
  id            String    @id @default(uuid()) @db.Uuid
  tokenHash     Bytes     @unique @map("token_hash")
  memberId      String?   @map("member_id") @db.Uuid
  joinRequestId String?   @map("join_request_id") @db.Uuid
  deviceLabel   String?   @map("device_label")
  createdAt     DateTime  @default(now()) @map("created_at")
  lastSeenAt    DateTime  @default(now()) @map("last_seen_at")
  revokedAt     DateTime? @map("revoked_at")

  member      Member?      @relation(fields: [memberId], references: [id], onDelete: Cascade)
  joinRequest JoinRequest? @relation(fields: [joinRequestId], references: [id], onDelete: Cascade)

  @@index([memberId])
  @@map("circle_sessions")
}

model FixedPin {
  id        String   @id @default(uuid()) @db.Uuid
  circleId  String   @map("circle_id") @db.Uuid
  label     String
  lat       Float
  lng       Float
  createdBy String?  @map("created_by") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at")

  circle        Circle         @relation(fields: [circleId], references: [id], onDelete: Cascade)
  creator       Member?        @relation(fields: [createdBy], references: [id], onDelete: SetNull)
  lastLocations LastLocation[]

  @@index([circleId])
  @@map("fixed_pins")
}

model LastLocation {
  memberId     String         @id @map("member_id") @db.Uuid
  source       LocationSource
  lat          Float?
  lng          Float?
  accuracyM    Float?         @map("accuracy_m")
  pinId        String?        @map("pin_id") @db.Uuid
  withMemberId String?        @map("with_member_id") @db.Uuid
  reportedBy   String?        @map("reported_by") @db.Uuid
  recordedAt   DateTime       @map("recorded_at")

  member     Member    @relation("MemberOwnLocation", fields: [memberId], references: [id], onDelete: Cascade)
  pin        FixedPin? @relation(fields: [pinId], references: [id], onDelete: SetNull)
  withMember Member?   @relation("WithMemberRef", fields: [withMemberId], references: [id], onDelete: SetNull)
  reporter   Member?   @relation("LocationReporterRef", fields: [reportedBy], references: [id], onDelete: SetNull)

  @@map("last_locations")
}

model LocationHistory {
  id         BigInt         @id @default(autoincrement())
  circleId   String         @map("circle_id") @db.Uuid
  memberId   String         @map("member_id") @db.Uuid
  source     LocationSource
  lat        Float?
  lng        Float?
  accuracyM  Float?         @map("accuracy_m")
  recordedAt DateTime       @map("recorded_at")

  circle Circle @relation(fields: [circleId], references: [id], onDelete: Cascade)
  member Member @relation(fields: [memberId], references: [id], onDelete: Cascade)

  @@index([recordedAt])
  @@index([memberId, recordedAt])
  @@map("location_history")
}

model SafetyStatus {
  memberId   String                  @id @map("member_id") @db.Uuid
  status     EmergencyReportedStatus
  reportedBy String?                 @map("reported_by") @db.Uuid
  createdAt  DateTime                @default(now()) @map("created_at")

  member   Member  @relation("MemberSafety", fields: [memberId], references: [id], onDelete: Cascade)
  reporter Member? @relation("SafetyReporter", fields: [reportedBy], references: [id], onDelete: SetNull)

  @@map("safety_statuses")
}

// ============================================================================
// D. OPERATOR AUTH & PILAR 3 — DISPOSISI REKOMENDASI & PEMBAGIAN PIC
// ============================================================================

enum OperatorRole {
  admin
  operator
}

enum RecommendationCategory {
  VAR
  VEN
  GERAKAN_TANAH
  GEMPA_BUMI
}

enum WorkPriority {
  Kritis
  Tinggi
  Sedang
  Rendah
}

enum AssignmentStatus {
  proposed
  approved
  needs_review
}

enum AssignmentOrigin {
  llm
  rules
  operator
}

model Operator {
  id           String       @id @default(uuid()) @db.Uuid
  username     String       @unique
  displayName  String       @map("display_name")
  passwordHash String       @map("password_hash")
  role         OperatorRole @default(operator)
  disabledAt   DateTime?    @map("disabled_at")
  lastSeenAt   DateTime?    @map("last_seen_at")
  createdAt    DateTime     @default(now()) @map("created_at")

  sessions          OperatorSession[]
  approvedAssigns   Assignment[]      @relation("ApprovedByOp")
  updatedAssigns    Assignment[]      @relation("UpdatedByOp")
  requestedQueue    ProposalQueue[]
  auditLogs         AuditLog[]
  triggeredDrills   EvacuationDrill[]

  @@map("operators")
}

model OperatorSession {
  tokenHash  Bytes     @id @map("token_hash")
  operatorId String    @map("operator_id") @db.Uuid
  createdAt  DateTime  @default(now()) @map("created_at")
  lastSeenAt DateTime  @default(now()) @map("last_seen_at")
  revokedAt  DateTime? @map("revoked_at")

  operator Operator @relation(fields: [operatorId], references: [id], onDelete: Cascade)

  @@index([operatorId])
  @@map("operator_sessions")
}

model Agency {
  id          String   @id // Mis. 'pic-polri', 'pic-basarnas', 'pic-bpbd'
  name        String   @unique
  role        String
  division    String?
  keywords    Json     // string[]
  regionFocus String?  @map("region_focus")
  maxCapacity Int      @map("max_capacity")
  active      Boolean  @default(true)
  updatedAt   DateTime @updatedAt @map("updated_at")

  primaryAssignments Assignment[]

  @@map("agencies")
}

model Recommendation {
  id                  String                 @id // 'VAR-SMR', 'VEN-<uuid>', 'GT-<id>', 'GEMPA-<id>'
  category            RecommendationCategory
  sourceRef           String                 @map("source_ref")
  title               String
  location            String
  province            String?
  lat                 Float?
  lng                 Float?
  officialStatus      String                 @map("official_status")
  officialStatusSince String?                @map("official_status_since")
  volcanoCode         String?                @map("volcano_code")
  magnitude           Float?
  depthKm             Float?                 @map("depth_km")
  tsunamiPotential    Boolean?               @map("tsunami_potential")
  publishedAt         DateTime               @map("published_at")
  publishedTz         String?                @map("published_tz")
  reporter            String?
  recommendationText  String                 @map("recommendation_text") @db.Text
  recommendationPts   Json                   @map("recommendation_points") // string[]
  sourceUrl           String?                @map("source_url")
  priority            WorkPriority
  contentHash         String                 @map("content_hash")
  isCurrent           Boolean                @default(true) @map("is_current")
  fetchedAt           DateTime               @map("fetched_at")

  assignment    Assignment?
  proposalQueue ProposalQueue?

  @@index([isCurrent, priority, publishedAt])
  @@index([category, isCurrent])
  @@map("recommendations")
}

model Assignment {
  recommendationId String           @id @map("recommendation_id")
  status           AssignmentStatus @default(proposed)
  origin           AssignmentOrigin
  model            String?
  basedOnHash      String           @map("based_on_hash")
  primaryAgencyId  String           @map("primary_agency_id")
  supportAgencyIds Json             @map("support_agency_ids") // string[] (0..3)
  priority         WorkPriority
  slaTarget        String           @map("sla_target")
  pointOwners      Json             @map("point_owners")       // (string | null)[]
  extraActions     Json             @default("[]") @map("extra_actions")
  reason           String?          @db.Text
  note             String?          @db.Text
  approvedSnapshot Json?            @map("approved_snapshot")
  version          Int              @default(1)
  approvedBy       String?          @map("approved_by") @db.Uuid
  approvedAt       DateTime?        @map("approved_at")
  updatedBy        String?          @map("updated_by") @db.Uuid
  updatedAt        DateTime         @updatedAt @map("updated_at")

  recommendation Recommendation @relation(fields: [recommendationId], references: [id], onDelete: Cascade)
  primaryAgency  Agency         @relation(fields: [primaryAgencyId], references: [id])
  approver       Operator?      @relation("ApprovedByOp", fields: [approvedBy], references: [id], onDelete: SetNull)
  updater        Operator?      @relation("UpdatedByOp", fields: [updatedBy], references: [id], onDelete: SetNull)

  @@index([status])
  @@index([primaryAgencyId])
  @@map("assignments")
}

model ProposalQueue {
  recommendationId String   @id @map("recommendation_id")
  includeApproved  Boolean  @default(false) @map("include_approved")
  requestedBy      String?  @map("requested_by") @db.Uuid
  requestedAt      DateTime @default(now()) @map("requested_at")

  recommendation Recommendation @relation(fields: [recommendationId], references: [id], onDelete: Cascade)
  requester      Operator?      @relation(fields: [requestedBy], references: [id], onDelete: SetNull)

  @@map("proposal_queue")
}

model AuditLog {
  id         BigInt   @id @default(autoincrement())
  at         DateTime @default(now())
  operatorId String?  @map("operator_id") @db.Uuid
  action     String
  target     String?
  detail     Json?

  operator Operator? @relation(fields: [operatorId], references: [id], onDelete: SetNull)

  @@index([target, at])
  @@map("audit_logs")
}

model LlmUsage {
  day      String // 'YYYY-MM-DD' WIB
  provider String
  requests Int    @default(0)

  @@id([day, provider])
  @@map("llm_usage")
}
```
