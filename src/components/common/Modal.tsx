'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
  variant?: 'default' | 'danger';
  isSubmitting?: boolean;
}

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  icon,
  children,
  confirmText,
  cancelText = '닫기',
  onConfirm,
  variant = 'default',
  isSubmitting = false,
}: ModalProps) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
        {/* Backdrop: translucent dark blur */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/40 backdrop-blur-md"
        />

        {/* Modal Card: iPhone Liquid Glassmorphism (white/20, border white/35, backdrop-blur-2xl) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 20 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl space-y-4"
        >
          {/* Header */}
          <div className="text-center">
            {icon && (
              <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/30 bg-white/15 text-white shadow-md">
                {icon}
              </div>
            )}
            <h3 className="text-lg font-black text-white tracking-tight drop-shadow">{title}</h3>
            {description && (
              <p className="mt-1.5 text-xs text-white/80 leading-relaxed font-medium">{description}</p>
            )}
          </div>

          {/* Custom children if provided */}
          {children}

          {/* Action buttons */}
          {(confirmText || cancelText) && (
            <div className="flex gap-2 pt-2">
              {cancelText && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="w-full rounded-2xl border border-white/30 bg-white/15 py-3 text-xs font-bold text-white transition hover:bg-white/25 active:scale-[0.98] disabled:opacity-50"
                >
                  {cancelText}
                </button>
              )}
              {confirmText && (
                <button
                  type="button"
                  onClick={onConfirm || onClose}
                  disabled={isSubmitting}
                  className={`w-full rounded-2xl py-3 text-xs font-extrabold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-50 ${
                    variant === 'danger'
                      ? 'bg-red-600/90 hover:bg-red-600 border border-red-400/40 shadow-red-900/30'
                      : 'bg-[#1A1A1A] hover:bg-black border border-white/20 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)]'
                  }`}
                >
                  {isSubmitting ? '처리 중...' : confirmText}
                </button>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
