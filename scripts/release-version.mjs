import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function nextVersion(base, tags) {
  const versions = tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).map((t) => t.slice(1));
  versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const last = versions[0];
  if (!last || base.localeCompare(last, 'en', { numeric: true }) > 0) return base;
  const [major, minor, patch] = last.split('.');
  return [major, minor, Number(patch) + 1].join('.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  pkg.version = nextVersion(pkg.version, git('tag', '--list').split('\n'));
  const range = git('tag', '--merged', 'HEAD', '--sort=-version:refname')
    .split('\n')
    .find((t) => /^v\d+\.\d+\.\d+$/.test(t));
  const notes = git('log', '--no-merges', '--format=- %s', range ? range + '..HEAD' : 'HEAD', '-30');
  writeFileSync(process.env.RUNNER_TEMP + '/notes.txt', notes || '工作室管理系统维护更新');
  writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
  appendFileSync(process.env.GITHUB_ENV, 'VERSION=' + pkg.version + '\n');
}
