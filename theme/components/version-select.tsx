import { useNavigate } from 'react-router';

import { pageBySlug, versionHomeHref, type Manifest, type ManifestPage } from '@/lib/content';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

/**
 * Switches between docs versions on the same page. A page that does not exist
 * in the target version falls back to that version's landing page.
 */
export function VersionSelect({ manifest, page }: { manifest: Manifest; page: ManifestPage }) {
  const navigate = useNavigate();
  if (manifest.versions.length < 2) return null;

  const choose = (id: string) => {
    const version = manifest.versions.find((entry) => entry.id === id);
    if (!version) return;
    const target = pageBySlug(manifest, page.slug, id);
    navigate(target && !target.draft ? target.href : versionHomeHref(manifest, version));
  };

  return (
    <NativeSelect
      aria-label="Version"
      value={page.version}
      onChange={(event) => choose(event.target.value)}
      className="text-xs font-medium text-muted-foreground"
    >
      {manifest.versions.map((version) => (
        <NativeSelectOption key={version.id} value={version.id}>
          {version.label}
          {version.current ? ' (latest)' : ''}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
