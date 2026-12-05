'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';

// Import AIDoctorChat with SSR disabled to prevent hydration issues
const AIDoctorChat = dynamic(
  () => import('@/components/AIDoctorChat'),
  { ssr: false }
);

export default function AIDoctorModal({ isOpen, onClose }) {
  // Close modal when clicking outside or pressing Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999]">
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-[10000] flex min-h-full items-center justify-center p-4">
        <div className="relative w-full max-w-2xl transform overflow-hidden rounded-2xl bg-white shadow-xl transition-all h-[85vh] max-h-[85vh] flex flex-col">
          <div className="flex-1 min-h-0 overflow-hidden">
            <AIDoctorChat onClose={onClose} />
          </div>
        </div>
      </div>
    </div>
  );
}
