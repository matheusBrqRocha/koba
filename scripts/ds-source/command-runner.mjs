import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const runCommand = async (
  command,
  args,
  { cwd, env = process.env, timeout = 120_000 } = {}
) => {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd,
      env,
      timeout,
      maxBuffer: 10 * 1024 * 1024,
      encoding: 'utf8'
    });
    return {
      ok: true,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      exitCode: 0
    };
  } catch (cause) {
    return {
      ok: false,
      stdout: typeof cause?.stdout === 'string' ? cause.stdout.trim() : '',
      stderr: typeof cause?.stderr === 'string' ? cause.stderr.trim() : '',
      exitCode: typeof cause?.code === 'number' ? cause.code : 1,
      reason: cause instanceof Error ? cause.message : 'falha desconhecida'
    };
  }
};
