import { Pencil } from 'lucide-react';
import { Button } from '#ui/button.tsx';
import { loadEditScreen } from '../editing/load-edit-screen.ts';

type EditButtonProps = { onEdit: () => void };

export function EditButton({ onEdit }: EditButtonProps) {
  return (
    <Button
      look="primary"
      title="Edit (E)"
      onPointerEnter={() => void loadEditScreen()}
      onFocus={() => void loadEditScreen()}
      onClick={onEdit}
    >
      <Pencil size={15} aria-hidden />
      Edit
    </Button>
  );
}
