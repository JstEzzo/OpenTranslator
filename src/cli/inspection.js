'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const formats = new Set(['.json', '.csv', '.tsv', '.po', '.mo', '.rpy', '.rpyc', '.rpa',
  '.pck', '.pak', '.utoc', '.locres', '.asar', '.rvdata2', '.rxdata', '.rvdata',
  '.ttf', '.otf', '.woff', '.woff2', '.png', '.dds', '.webp']);

function inspect(game) {
  const counts = {};
  const languages = new Set();
  const graphicsCandidates = [];
  const pending = [game];
  let visited = 0;
  let unreadableDirectories = 0;
  while (pending.length && visited < 25000) {
    let entries;
    const directory = pending.pop();
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
    catch { unreadableDirectories++; continue; }
    for (const entry of entries) {
      if (++visited > 25000) break;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory() && !entry.name.startsWith('.') && !['node_modules', 'save', 'saves'].includes(entry.name.toLowerCase())) {
        pending.push(absolute);
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      if (formats.has(extension)) counts[extension] = (counts[extension] || 0) + 1;
      const relative = path.relative(game, absolute).split(path.sep).join('/');
      const locale = /(?:^|\/)(?:i18n|l10n|locales|localization)\/([a-z]{2,3}(?:[-_][a-z0-9]{2,8})*)\.json$/i.exec(relative);
      if (locale) languages.add(locale[1]);
      if (graphicsCandidates.length < 30 && /\.(png|webp|dds)$/i.test(relative) &&
          /(?:^|\/)(?:ui|menu|titles[12]?|localization)(?:\/|$)/i.test(relative)) graphicsCandidates.push(relative);
    }
  }
  let configuredLocale = null;
  for (const filename of ['data/System.json', 'www/data/System.json']) {
    const candidate = path.join(game, filename);
    if (!fs.existsSync(candidate)) continue;
    try {
      const stat = fs.lstatSync(candidate);
      if (stat.isFile() && stat.size < 4 * 1024 * 1024) {
        const { locale } = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (typeof locale === 'string') configuredLocale = { value: locale, evidence: filename, confidence: 'HIGH' };
      }
    } catch { continue; }
    if (configuredLocale) break;
  }
  return { visited, truncated: visited >= 25000, unreadableDirectories, formats: counts,
    detectedLanguages: [...languages], configuredLocale, runtimeLocale: 'UNKNOWN',
    graphicsCandidates, graphicsTextVerified: false, encryption: 'UNKNOWN' };
}

function runningProcesses(game) {
  if (process.platform !== 'win32') return { checked: false, running: [] };
  const prefix = path.join(game, path.sep);
  const command = [
    '$prefix = $env:OPENT_GAME_PREFIX',
    '$matches = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) } | Select-Object -ExpandProperty Id)',
    'ConvertTo-Json -InputObject $matches -Compress'
  ].join('; ');
  try {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
      { env: { ...process.env, OPENT_GAME_PREFIX: prefix }, windowsHide: true, timeout: 10000, encoding: 'utf8' });
    return { checked: true, running: JSON.parse(output.replace(/^\uFEFF/, '').trim()) };
  } catch {
    return { checked: false, running: [] };
  }
}

module.exports = { inspect, runningProcesses };
