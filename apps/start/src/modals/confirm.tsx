import { popModal } from '.';
import { ModalContent, ModalHeader } from './Modal/Container';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter } from '@/components/ui/dialog';

export interface ConfirmProps {
  title: string;
  text: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

export default function Confirm({
  title,
  text,
  confirmLabel = 'Yes',
  onConfirm,
  onCancel,
}: ConfirmProps) {
  return (
    <ModalContent>
      <ModalHeader title={title} />
      <DialogDescription className="-mt-2 text-base text-foreground">
        {text}
      </DialogDescription>
      <DialogFooter>
        <Button
          onClick={() => {
            popModal('Confirm');
            onCancel?.();
          }}
          variant="outline"
        >
          Cancel
        </Button>
        <Button
          onClick={() => {
            popModal('Confirm');
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </ModalContent>
  );
}
