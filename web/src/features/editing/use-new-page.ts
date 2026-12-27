import { useNavigate } from '@tanstack/react-router';

export function useNewPage(): (parent: string, title?: string) => void {
  const navigate = useNavigate();
  return (parent, title) =>
    void navigate({
      to: '/$',
      params: { _splat: '_new' },
      search: { draft: crypto.randomUUID(), parent, ...(title !== undefined && { title }) },
    });
}
