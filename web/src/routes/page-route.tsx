import { getRouteApi, useLocation } from '@tanstack/react-router';
import { lazy, Suspense, useMemo } from 'react';
import { loadEditScreen } from '../features/editing/load-edit-screen.ts';
import { ReadScreen } from '../features/reading/read-screen.tsx';

const EditScreen = lazy(() => loadEditScreen().then((module) => ({ default: module.EditScreen })));

const route = getRouteApi('/$');

export function PageRoute() {
  const { _splat: path = '' } = route.useParams();
  const { edit, history, version, draft, parent, title } = route.useSearch();
  const { hash } = useLocation();
  const isNew = path === '_new';
  const target = useMemo(
    () =>
      isNew
        ? ({ kind: 'new', draftId: draft ?? '', parent: parent ?? '' } as const)
        : ({ kind: 'page', path } as const),
    [isNew, draft, parent, path],
  );

  if (isNew || edit) {
    return (
      <Suspense>
        <EditScreen
          target={target}
          fresh={isNew && parent !== undefined ? { title: title ?? '' } : null}
        />
      </Suspense>
    );
  }
  return (
    <ReadScreen key={path} path={path} hash={hash} history={history ?? false} version={version} />
  );
}
