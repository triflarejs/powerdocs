import { loadConfig, type LoadedConfig } from '../core/config.ts';
import { findBrokenLinks } from '../core/links.ts';
import { prepareSiteVersions } from '../site/prepare.ts';
import { plural } from './format.ts';

export interface CheckFinding {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface CheckSummary {
  pages: number;
  drafts: number;
  warnings: number;
  versions: number;
  brokenLinks: number;
}

export interface CheckResult {
  code: number;
  summary: CheckSummary;
  findings: CheckFinding[];
}

function findingLine(source: string, line: number, href: string, reason: string, label?: string): string {
  return `${label ? `[${label}] ` : ''}${source}:${line} ${href} - ${reason}`;
}

/**
 * Validates everything the build reads, without running a build. Archived
 * versions are checked too, but their findings are warnings: the content is
 * frozen in its tag and can only change with a new release.
 */
export async function runCheck({
  root,
  config = loadConfig(root),
}: {
  root: string;
  config?: LoadedConfig;
}): Promise<CheckResult> {
  const prepared = await prepareSiteVersions({ projectRoot: root, config });

  let pages = 0;
  let drafts = 0;
  let failures = 0;
  let warnings = 0;
  const findings: CheckFinding[] = [];

  for (const entry of prepared.versions) {
    pages += entry.pages.filter((page) => !page.draft).length;
    drafts += entry.pages.filter((page) => page.draft).length;

    if (config.check.brokenLinks === 'off') continue;
    const broken = findBrokenLinks(entry.pages, {
      basePath: config.output.basePath,
    });
    const label = entry.version.current ? undefined : entry.version.label;
    for (const finding of broken) {
      const line = findingLine(finding.source, finding.line, finding.href, finding.reason, label);
      if (entry.version.current && config.check.brokenLinks === 'error') {
        findings.push({ severity: 'error', code: 'E_CHECK_BROKEN_LINK', message: line });
        failures += 1;
      } else {
        findings.push({ severity: 'warning', code: 'W_CHECK_ARCHIVED', message: line });
        warnings += 1;
      }
    }
  }

  const summary: CheckSummary = {
    pages,
    drafts,
    warnings,
    versions: prepared.versions.length,
    brokenLinks: failures,
  };
  return { code: failures > 0 ? 1 : 0, summary, findings };
}

/** Human summary for a successful check. */
export function checkMessage(summary: CheckSummary): string {
  const versions = summary.versions > 1 ? ` across ${plural(summary.versions, 'version')}` : '';
  const skipped = summary.drafts > 0 ? `, ${plural(summary.drafts, 'draft')} skipped` : '';
  return `${plural(summary.pages, 'page')} checked${versions}${skipped}`;
}
