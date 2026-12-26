'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { ReactNode, useRef } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  title: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

const maxWidthClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
};

/** A window over the page. Radix keeps the focus inside and closes it on Escape. */
export function Modal({ isOpen, onClose, children, title, maxWidth = 'md' }: ModalProps) {
  // Radix returns the focus only to its own trigger button, which this window does not have
  const opener = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <Dialog.Content
            aria-describedby={undefined}
            onOpenAutoFocus={() => {
              opener.current = document.activeElement as HTMLElement | null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
            className={`max-h-[90vh] w-full overflow-y-auto rounded-lg bg-white p-6 ${maxWidthClasses[maxWidth]}`}
          >
            <div className="mb-4 flex items-start justify-between">
              <Dialog.Title className="text-lg font-semibold text-gray-900">{title}</Dialog.Title>
              <Dialog.Close className="text-2xl leading-none text-gray-500 hover:text-gray-700" aria-label="Close">
                ×
              </Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
