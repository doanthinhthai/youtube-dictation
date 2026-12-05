import { spawnSync } from 'node:child_process';
import { closeSync, fsyncSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { requireVocabularyBackup } from '../dist/vocabulary-backup.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const checksum = /^[0-9a-f]{32}$/;

function requirePlan(plan, account) {
  if (plan?.accountId !== account || !checksum.test(plan.sourceChecksum)
    || !plan.selections || Array.isArray(plan.selections) || typeof plan.selections !== 'object') {
    throw new Error('Tệp phương án phải có accountId, sourceChecksum và selections hợp lệ.');
  }
  return plan;
}

export async function submitMerge({ account, plan, backupPath, confirm }, db) {
  if (!uuid.test(account) || confirm !== 'MERGE:' + account) {
    throw new Error('Cần xác nhận bằng MERGE: kèm đúng UUID tài khoản.');
  }
  if (!backupPath) throw new Error('Cần đường dẫn mới để lưu bản sao JSON trước khi áp dụng.');
  requirePlan(plan, account);
  const report = await db.readReport(account, plan.selections);
  const complete = Object.keys(report.selections).length === Object.keys(plan.selections).length
    && Object.entries(report.selections).every(([group, ordinal]) => plan.selections[group] === ordinal);
  if (report.accountId !== account || report.sourceChecksum !== plan.sourceChecksum || !report.planReady || !complete) {
    throw new Error('Dữ liệu đã đổi hoặc phương án chưa đầy đủ. Hãy xem trước lại.');
  }
  const original = requireVocabularyBackup(await db.readBackup(account), account);
  if (original.sourceChecksum !== plan.sourceChecksum) {
    throw new Error('Dữ liệu đã đổi trong lúc tạo bản sao. Hãy xem trước lại.');
  }
  await db.writeFile(backupPath, original);
  return db.stage(account, plan.sourceChecksum, plan.selections);
}

function postgres(useDocker) {
  const flags = ['-X', '--no-password', '-qAt', '-v', 'ON_ERROR_STOP=1'];
  const connection = ['PGHOST', 'PGPORT', 'PGUSER', 'PGDATABASE', 'PGPASSWORD', 'PGSSLMODE', 'PGCLIENTENCODING'];
  const dockerArgs = ['run', '--pull=never', '--rm', '-i', ...connection.flatMap(key => ['--env', key]),
    'postgres:18.6', 'psql', ...flags];
  const executable = useDocker ? 'docker' : 'psql';
  const query = (call, readOnly = true) => {
    const result = spawnSync(executable, useDocker ? dockerArgs : flags, {
      input: readOnly ? 'begin read only;\nselect ' + call + ';\nrollback;\n' : 'select ' + call + ';\n',
      encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' }, maxBuffer: 256 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr.trim() || 'Lệnh PostgreSQL thất bại.');
    if (!result.stdout.trim()) throw new Error('PostgreSQL không trả về dữ liệu cho tài khoản.');
    return JSON.parse(result.stdout);
  };
  // UUID and checksum are validated before reaching this adapter. Base64 keeps JSON out of SQL syntax.
  const json = value => "convert_from(decode('" + Buffer.from(JSON.stringify(value)).toString('base64') + "','base64'),'UTF8')::jsonb";
  return {
    readReport: (account, selections) => query("public.dicta_vocab_rollout_report('" + account + "'::uuid," + json(selections) + ')'),
    readBackup: account => query("public.dicta_vocab_snapshot('" + account + "'::uuid)"),
    stage: (account, hash, selections) => query("public.dicta_vocab_stage_merge('" + account + "'::uuid,'" + hash + "'," + json(selections) + ')', false),
    writeFile: writeNewJson,
  };
}

function writeNewJson(path, value) {
  const file = openSync(path, 'wx', 0o600);
  try {
    writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

async function main(argv) {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      account: { type: 'string' }, plan: { type: 'string' }, 'plan-out': { type: 'string' },
      'backup-out': { type: 'string' }, confirm: { type: 'string' }, docker: { type: 'boolean' },
    },
  });
  const [mode] = positionals;
  const account = values.account?.toLowerCase();
  if (positionals.length !== 1 || !['report','preview','export','apply'].includes(mode) || !uuid.test(account ?? '')) {
    throw new Error('Dùng report, preview, export hoặc apply với --account UUID. Xem hướng dẫn rollout.');
  }
  const plan = values.plan && requirePlan(JSON.parse(readFileSync(values.plan, 'utf8')), account);
  const db = postgres(values.docker);
  const backupPath = values['backup-out'];
  if (mode === 'apply') {
    const result = await submitMerge({ account, plan, backupPath, confirm: values.confirm }, db);
    console.log(JSON.stringify({ ...result, backupPath }, null, 2));
    return;
  }
  if (mode === 'export') {
    if (!backupPath) throw new Error('Cần --backup-out để lưu bản sao.');
    writeNewJson(backupPath, requireVocabularyBackup(db.readBackup(account), account));
    console.log(backupPath);
    return;
  }
  const report = db.readReport(account, plan?.selections ?? {});
  if (plan && report.sourceChecksum !== plan.sourceChecksum) throw new Error('Dữ liệu nguồn đã đổi. Tạo phương án mới.');
  if (values['plan-out']) {
    writeNewJson(values['plan-out'], { accountId: account, sourceChecksum: report.sourceChecksum, selections: report.selections });
  }
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
