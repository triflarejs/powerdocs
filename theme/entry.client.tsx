import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import manifest from '@powerdocs/manifest';

import { App } from './root';
import { basePath } from './lib/powerdocs';
import './app.css';

const container = document.getElementById('root');
if (container) {
  const app = (
    <BrowserRouter basename={basePath || '/'}>
      <App manifest={manifest} />
    </BrowserRouter>
  );
  // A production page is prerendered and hydrates the server HTML. The dev
  // server sends an empty root, so it mounts the app instead.
  if (container.hasChildNodes()) {
    hydrateRoot(container, app);
  } else {
    createRoot(container).render(app);
  }
}
