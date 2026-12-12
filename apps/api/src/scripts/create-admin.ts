import { prisma } from "../db";

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export function validatePassword(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Kata sandi minimal ${PASSWORD_MIN} karakter.`;
  if (pw.length > PASSWORD_MAX) return `Kata sandi maksimal ${PASSWORD_MAX} karakter.`;
  return null;
}

export function hashPassword(pw: string): Promise<string> {
  return Bun.password.hash(pw, { algorithm: "argon2id" });
}

function parseArgs(argv: string[]): { username?: string; name?: string } {
  const out: { username?: string; name?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--username") out.username = argv[++i];
    else if (argv[i] === "--name") out.name = argv[++i];
  }
  return out;
}

/** Baca kata sandi dari stdin. Di TTY: tanpa echo. Non-TTY (pipe): satu baris. */
async function readSecret(prompt: string): Promise<string> {
  process.stderr.write(prompt);
  const stdin = process.stdin;
  if (stdin.isTTY) {
    return new Promise((resolve) => {
      let buf = "";
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding("utf8");
      const onData = (ch: string) => {
        for (const c of ch) {
          if (c === "\r" || c === "\n" || c === "\u0004") {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.off("data", onData);
            process.stderr.write("\n");
            return resolve(buf);
          }
          if (c === "\u0003") process.exit(130);
          if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1);
          else buf += c;
        }
      };
      stdin.on("data", onData);
    });
  }
  const text = await new Response(Bun.stdin.stream()).text();
  return text.split(/\r?\n/)[0] ?? "";
}

async function main() {
  const { username, name } = parseArgs(process.argv.slice(2));
  if (!username || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    console.error('Gunakan: --username <3-32 karakter [a-zA-Z0-9_.-]> --name "<nama tampilan>"');
    process.exit(1);
  }
  const displayName = (name ?? username).trim().slice(0, 80) || username;

  const pw = await readSecret("Kata sandi (tidak ditampilkan): ");
  const err = validatePassword(pw);
  if (err) {
    console.error(err);
    process.exit(1);
  }

  const passwordHash = await hashPassword(pw);
  const uname = username.toLowerCase();
  const existing = await prisma.operator.findUnique({ where: { username: uname } });

  if (existing) {
    await prisma.$transaction([
      prisma.operator.update({
        where: { id: existing.id },
        data: { passwordHash, displayName, role: "admin", disabledAt: null },
      }),
      // Reset sandi mencabut seluruh sesi lama.
      prisma.operatorSession.updateMany({
        where: { operatorId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    console.log(`Akun admin "${uname}" diperbarui (sandi direset, sesi lama dicabut).`);
  } else {
    await prisma.operator.create({
      data: { username: uname, displayName, passwordHash, role: "admin" },
    });
    console.log(`Akun admin "${uname}" dibuat.`);
  }
}

if (import.meta.main) {
  try {
    await main();
  } finally {
    await prisma.$disconnect();
  }
}
