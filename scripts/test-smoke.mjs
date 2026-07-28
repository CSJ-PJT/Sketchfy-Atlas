import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const issues = [];

const hasEnvSecretPattern = /SUPABASE_SECRET_KEY|service_role|sb_secret_|connection string|password=/i;

function ensureFile(filePath, message) {
  if (!fs.existsSync(filePath)) {
    issues.push(message);
    return false;
  }
  return true;
}

const distPath = path.join(root, 'dist', 'index.html');
ensureFile(distPath, 'dist/index.html 파일이 없습니다.');

const routeFiles = [
  'src/routes/NotFoundPage.tsx',
  'src/features/auth/LoginPage.tsx',
  'src/features/auth/SignupPage.tsx',
  'src/features/auth/ForgotPasswordPage.tsx',
  'src/features/auth/UpdatePasswordPage.tsx',
  'src/features/profile/ProfilePage.tsx',
  'src/features/lobby/LobbyPage.tsx',
  'src/features/room/RoomPage.tsx',
  'src/features/game/ResultPage.tsx',
  'src/features/auth/AuthCallbackPage.tsx',
];

for (const file of routeFiles) {
  ensureFile(path.join(root, file), `필수 라우트 파일 누락: ${file}`);
}

const migrationPath = path.join(root, 'supabase', 'migrations');
if (fs.existsSync(migrationPath)) {
  const migrationFiles = fs.readdirSync(migrationPath).filter((name) => name.endsWith('.sql'));
  if (migrationFiles.length === 0) {
    issues.push('SQL migration 파일이 없습니다.');
  } else {
    const target = migrationFiles.find((name) => name.includes('create_sketchfy_mvp'));
    if (!target) {
      issues.push('create_sketchfy_mvp 마이그레이션 파일이 없습니다.');
    } else {
      const seedFile = path.join(migrationPath, target);
      const text = fs.readFileSync(seedFile, 'utf8');
      const match = text.match(/\('\s*[^']*'\s*,\s*'[^']*'\)/g) || [];
      if (match.length < 150) {
        issues.push(`seed word가 150개 미만으로 보입니다. (${match.length})`);
      }
    }
  }
} else {
  issues.push('supabase/migrations 폴더가 없습니다.');
}

for (const file of routeFiles) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) {
    continue;
  }
  const content = fs.readFileSync(p, 'utf8');
  if (hasEnvSecretPattern.test(content)) {
    issues.push(`보안 패턴 가능성: ${path.relative(root, p)}`);
  }
}

const envLocal = path.join(root, '.env.local');
if (fs.existsSync(envLocal)) {
  const envContent = fs.readFileSync(envLocal, 'utf8');
  if (hasEnvSecretPattern.test(envContent)) {
    issues.push('.env.local 내 보안 키 노출 패턴이 탐지되었습니다.');
  }
}

if (issues.length > 0) {
  console.error('SMOKE CHECK FAILED');
  for (const issue of issues) {
    console.error(`- ${issue}`);
  }
  process.exit(1);
}

console.log('SMOKE CHECK PASSED');
process.exit(0);
