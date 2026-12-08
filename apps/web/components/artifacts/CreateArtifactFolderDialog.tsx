'use client';

import { useState, type FormEvent } from 'react';
import { FolderPlus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCreateArtifactFolder } from '@/hooks/useArtifactFolders';
import { toastError } from '@/lib/toast';

type CreateArtifactFolderDialogProps = {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Creates a project folder; the slug is derived server-side from the name. */
export const CreateArtifactFolderDialog = ({
  projectId,
  open,
  onOpenChange,
}: CreateArtifactFolderDialogProps) => {
  const [name, setName] = useState('');

  const { mutate: createFolder, isPending } = useCreateArtifactFolder({
    onSuccess: () => {
      setName('');
      onOpenChange(false);
    },
    onError: toastError,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    createFolder({ projectId, name: trimmed });
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) setName('');
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="size-4 text-muted-foreground" aria-hidden="true" />
            New folder
          </DialogTitle>
          <DialogDescription>
            Group this project’s artifacts. You can move files into it later.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="artifact-folder-name" className="text-xs font-semibold text-foreground">
              Folder name
            </label>
            <Input
              id="artifact-folder-name"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Product Specs & Contracts"
              maxLength={255}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isPending} disabled={!name.trim()}>
              Create folder
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
