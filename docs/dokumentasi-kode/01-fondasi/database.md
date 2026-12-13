[Indeks](../README.md) / Fondasi aplikasi

# Model dan relasi Prisma

## Alur dan data

Worker menulis Recommendation, ProposalQueue dan Assignment. Identitas rekomendasi menghubungkan usulan dengan sumbernya. Agency menyimpan kapasitas. Operator dan OperatorSession mengidentifikasi pelaku tindakan. Periksa AuditLog untuk jejak tindakan.

## Aturan dan batasan

CitizenDevice dan CitizenEmergencyState berbeda dari Member dan CircleSession. FixedPin adalah titik pilihan anggota. LastLocation mewakili posisi terakhir, LocationHistory menyimpan riwayat. Jangan gabungkan identitas hanya berdasarkan koordinat.

## Cara memeriksa

Jalankan `docker compose exec api bun run prisma:validate`. Sebelum mengubah kolom, telusuri @map, relasi, aturan `onDelete` dan pemakaian store. Perubahan skema memerlukan migrasi yang diuji terpisah.

## Kamus model

Nama dalam kolom terakhir mengikuti Prisma, termasuk relasi. Buka nama model untuk melihat tipe, pemetaan kolom fisik, indeks dan batasan unik.

| Model | Tabel | Field dan relasi |
|---|---|---|
| [MagmaAuth](../../../apps/api/prisma/schema.prisma#L16) | `magma_auth` | `id`, `token`, `expiredAt`, `lastLoginAt`, `loginBlockedUntil`, `updatedAt` |
| [SyncState](../../../apps/api/prisma/schema.prisma#L27) | `sync_state` | `job`, `lastSuccessAt`, `lastAttemptAt`, `consecutiveFails`, `lastError`, `notBefore` |
| [Volcano](../../../apps/api/prisma/schema.prisma#L38) | `volcanoes` | `code`, `name`, `nameNorm`, `regency`, `province`, `nearestCity`, `elevationM`, `lat`, `lng`, `statusLevel`, `statusLabel`, `statusSince`, `statusTz`, `hasVona`, `smithsonianId`, `fetchedAt`, `recommendations`, `drills` |
| [VolcanoRecommendation](../../../apps/api/prisma/schema.prisma#L64) | `VolcanoRecommendation` | `volcanoCode`, `source`, `sourceRef`, `publishedAt`, `recommendation`, `extracted` |
| [GeohazardCache](../../../apps/api/prisma/schema.prisma#L80) | `geohazard_cache` | `gridKey`, `payload`, `fetchedAt` |
| [MagmaEventSeen](../../../apps/api/prisma/schema.prisma#L89) | `magma_events_seen` | `source`, `ref`, `seenAt` |
| [CitizenDevice](../../../apps/api/prisma/schema.prisma#L121) | `citizen_devices` | `id`, `publicTag`, `sessionTokenHash`, `vulnerability`, `consentGivenAt`, `pushEndpoint`, `pushP256dh`, `pushAuth`, `nearestVolcanoCode`, `lat`, `lng`, `accuracyM`, `distanceKm`, `bearingDeg`, `sectorName`, `insidePrimaryZone`, `inSectorWarning`, `gridKey`, `locationUpdatedAt`, `lastSeenAt`, `createdAt`, `emergencyState` |
| [CitizenEmergencyState](../../../apps/api/prisma/schema.prisma#L150) | `CitizenEmergencyState` | `deviceId`, `volcanoCode`, `incidentRef` |
| [EvacuationDrill](../../../apps/api/prisma/schema.prisma#L169) | `evacuation_drills` | `id`, `volcanoCode`, `triggeredBy`, `startedAt`, `expiresAt`, `stoppedAt`, `volcano`, `operator` |
| [Circle](../../../apps/api/prisma/schema.prisma#L211) | `circles` | `id`, `code`, `name`, `emergencyUntil`, `emergencyVolcanoCode`, `emergencyReason`, `createdAt`, `members`, `joinRequests`, `fixedPins`, `locationHistory` |
| [Member](../../../apps/api/prisma/schema.prisma#L228) | `members` | `id`, `circleId`, `nickname`, `nicknameNorm`, `role`, `lastSeenAt`, `createdAt`, `circle`, `sessions`, `lastLocation`, `accompanying`, `reportedLocs`, `locationHistory`, `safetyStatus`, `reportedSafety`, `createdPins`, `targetedJoins`, `decidedJoins` |
| [JoinRequest](../../../apps/api/prisma/schema.prisma#L253) | `join_requests` | `id`, `circleId`, `nickname`, `nicknameNorm`, `type`, `targetMemberId`, `verificationCode`, `deviceLabel`, `status`, `decidedBy`, `decidedAt`, `createdAt`, `expiresAt`, `circle`, `targetMember`, `decider`, `sessions` |
| [CircleSession](../../../apps/api/prisma/schema.prisma#L277) | `circle_sessions` | `id`, `tokenHash`, `memberId`, `joinRequestId`, `deviceLabel`, `createdAt`, `lastSeenAt`, `revokedAt`, `member`, `joinRequest` |
| [FixedPin](../../../apps/api/prisma/schema.prisma#L294) | `fixed_pins` | `id`, `circleId`, `label`, `lat`, `lng`, `createdBy`, `createdAt`, `circle`, `creator`, `lastLocations` |
| [LastLocation](../../../apps/api/prisma/schema.prisma#L311) | `last_locations` | `memberId`, `source`, `lat`, `lng`, `accuracyM`, `pinId`, `withMemberId`, `reportedBy`, `recordedAt`, `member`, `pin`, `withMember`, `reporter` |
| [LocationHistory](../../../apps/api/prisma/schema.prisma#L330) | `location_history` | `id`, `circleId`, `memberId`, `source`, `lat`, `lng`, `accuracyM`, `recordedAt`, `circle`, `member` |
| [SafetyStatus](../../../apps/api/prisma/schema.prisma#L348) | `safety_statuses` | `memberId`, `status`, `reportedBy`, `createdAt`, `member`, `reporter` |
| [Operator](../../../apps/api/prisma/schema.prisma#L395) | `operators` | `id`, `username`, `displayName`, `passwordHash`, `role`, `disabledAt`, `lastSeenAt`, `createdAt`, `sessions`, `approvedAssigns`, `updatedAssigns`, `requestedQueue`, `auditLogs`, `triggeredDrills` |
| [OperatorSession](../../../apps/api/prisma/schema.prisma#L415) | `operator_sessions` | `tokenHash`, `operatorId`, `createdAt`, `lastSeenAt`, `revokedAt`, `operator` |
| [Agency](../../../apps/api/prisma/schema.prisma#L428) | `agencies` | `id`, `name`, `role`, `division`, `keywords`, `regionFocus`, `maxCapacity`, `active`, `updatedAt`, `primaryAssignments` |
| [Recommendation](../../../apps/api/prisma/schema.prisma#L444) | `recommendations` | `id`, `category`, `sourceRef`, `title`, `location`, `province`, `lat`, `lng`, `officialStatus`, `officialStatusSince`, `volcanoCode`, `magnitude`, `depthKm`, `tsunamiPotential`, `publishedAt`, `publishedTz`, `reporter`, `recommendationText`, `recommendationPts`, `sourceUrl`, `priority`, `contentHash`, `isCurrent`, `fetchedAt`, `assignment`, `proposalQueue` |
| [Assignment](../../../apps/api/prisma/schema.prisma#L478) | `assignments` | `recommendationId`, `status`, `origin`, `model`, `basedOnHash`, `primaryAgencyId`, `supportAgencyIds`, `priority`, `slaTarget`, `pointOwners`, `extraActions`, `reason`, `note`, `approvedSnapshot`, `version`, `approvedBy`, `approvedAt`, `updatedBy`, `updatedAt`, `recommendation`, `primaryAgency`, `approver`, `updater` |
| [ProposalQueue](../../../apps/api/prisma/schema.prisma#L509) | `proposal_queue` | `recommendationId`, `includeApproved`, `requestedBy`, `requestedAt`, `recommendation`, `requester` |
| [AuditLog](../../../apps/api/prisma/schema.prisma#L521) | `audit_logs` | `id`, `at`, `operatorId`, `action`, `target`, `detail`, `operator` |
| [LlmUsage](../../../apps/api/prisma/schema.prisma#L535) | `llm_usage` | `day`, `provider`, `requests` |

Lihat [spesifikasi database](../../unified_database_schema.md) untuk konteks desain.

## Lokasi implementasi

- [`apps/api/prisma/schema.prisma`](../../../apps/api/prisma/schema.prisma)
- [`apps/api/src/db.ts`](../../../apps/api/src/db.ts)
- [`apps/api/src/worker/storage.ts`](../../../apps/api/src/worker/storage.ts) → [`proposalQueue`](../../../apps/api/src/worker/storage.ts#L808), [`auditLogs`](../../../apps/api/src/worker/storage.ts#L809)
- [`apps/api/src/routes/operator/pic-store.ts`](../../../apps/api/src/routes/operator/pic-store.ts) → [`proposalQueue`](../../../apps/api/src/routes/operator/pic-store.ts#L1505), [`auditLogs`](../../../apps/api/src/routes/operator/pic-store.ts#L1515)

[Spesifikasi terkait](../../brief_ekosistem_aplikasi.md) · [Kontrak API](../../unified_api_contract.md) · [Model data](../01-fondasi/database.md)

Berikutnya → [Komponen dan tampilan](design-system.md)
