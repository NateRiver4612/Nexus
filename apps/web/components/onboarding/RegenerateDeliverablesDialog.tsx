import { RotateCw } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type RegenerateDeliverablesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
};

export const RegenerateDeliverablesDialog = ({
  open,
  onOpenChange,
  onConfirm,
  isPending,
}: RegenerateDeliverablesDialogProps) => {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!isPending) {
          onOpenChange(next);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <RotateCw className="size-5 text-primary-foreground" />
            Regenerate suggestions?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This replaces your current deliverables with a fresh set built from your latest
            project details and sources. Your current selection will be cleared, so you&apos;ll
            need to pick the deliverables again.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {isPending && <RotateCw className="size-4 animate-spin" />}
            Regenerate suggestions
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default RegenerateDeliverablesDialog;
