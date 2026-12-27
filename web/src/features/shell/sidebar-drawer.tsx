import { useModal } from '#ui/dialog.tsx';
import { Sidebar } from './sidebar.tsx';
import styles from './sidebar-drawer.module.css';

export function SidebarDrawer({ onClose }: { onClose: () => void }) {
  const ref = useModal();
  return (
    <dialog
      ref={ref}
      aria-label="Pages"
      className={styles.drawer}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <Sidebar />
    </dialog>
  );
}
