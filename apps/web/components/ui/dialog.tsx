'use client';

import {
  forwardRef,
  type ComponentProps,
  type ComponentPropsWithoutRef,
  type ElementRef,
} from 'react';
import * as DialogPrimitive from 'radix-ui/dialog';
import { X } from 'lucide-react';

import { AnimatedHeight } from '@/components/ui/animated-height';
import { cn } from '@/lib/utils';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = forwardRef<
  ElementRef<typeof DialogPrimitive.Overlay>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type DialogContentProps = ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  /** Layout and padding for the content body. */
  contentClassName?: string;
  /** Set false when the dialog owns its scrolling layout (e.g. pinned header + scrolling body). */
  animateHeight?: boolean;
};

const DialogContent = forwardRef<ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  ({ className, children, contentClassName, animateHeight = true, ...props }, ref) => (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 duration-150 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          animateHeight
            ? 'w-max'
            : cn(
                'grid max-h-[90vh] w-[calc(100%-2rem)] max-w-lg gap-4 overflow-y-auto rounded-shell border border-border bg-card p-6 text-card-foreground shadow-2xl sm:p-8',
                className,
              ),
        )}
        {...props}
      >
        {animateHeight ? (
          <AnimatedHeight
            className={cn(
              'max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto rounded-shell border border-border bg-card text-card-foreground shadow-2xl',
              className,
            )}
            contentClassName={cn('grid gap-4 p-6 sm:p-8', contentClassName)}
          >
            {children}
          </AnimatedHeight>
        ) : (
          children
        )}
        <DialogPrimitive.Close className="absolute right-5 top-5 flex size-9 items-center justify-center rounded-pill bg-surface-secondary text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/70 disabled:pointer-events-none">
          <X className="size-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  ),
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div className={cn('flex flex-col space-y-2 text-left', className)} {...props} />;
};

const DialogFooter = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div className={cn('flex flex-row justify-end gap-2', className)} {...props} />;
};

const DialogTitle = forwardRef<
  ElementRef<typeof DialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-bold leading-none tracking-tight', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = forwardRef<
  ElementRef<typeof DialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
