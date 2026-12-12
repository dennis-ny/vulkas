import { prisma } from "../db";
import { seedAgencies } from "../seed/agencies";

try {
  const r = await seedAgencies(prisma);
  console.log(
    r.seeded
      ? `Seed agencies: ${r.count} instansi dibuat.`
      : `Seed agencies dilewati: tabel sudah berisi ${r.count} instansi.`,
  );
} finally {
  await prisma.$disconnect();
}
