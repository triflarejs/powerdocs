import { dirname, resolve } from 'node:path';

import { loadConfig, type LoadedConfig } from '../core/config.ts';

export interface ProjectConfig {
  root: string;
  config: LoadedConfig;
}

/**
 * Load the project config from a config path. The config file's directory is
 * the project root, so content and output paths resolve next to the file.
 * A missing config file falls back to the defaults.
 */
export function loadProjectConfig(configPath: string): ProjectConfig {
  const resolved = resolve(configPath);
  const root = dirname(resolved);
  return { root, config: loadConfig(root, resolved) };
}
