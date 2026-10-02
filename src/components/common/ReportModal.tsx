'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, ShieldAlert, Check } from 'lucide-react';
import { savePlaylistReport } from '@/lib/supabase/services';

const REPORT_REASONS = [
  '부적절한 보관함 이름 / 설명',
  '스팸 / 광고성 콘텐츠',
  '불쾌감을 주는 단어 사용',
  '기타 사유',
];

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reporterId?: string;
  reportedPlaylistId: string;
  reportedPlaylistTitle: string;
  reportedProfileId?: string;
  onSuccess?: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  reporterId,
  reportedPlaylistId,
  reportedPlaylistTitle,
  reportedProfileId,
  onSuccess,
}) => {
  const [selectedReason, setSelectedReason] = useState<string>(REPORT_REASONS[0]);
  const [detailText, setDetailText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setIsSubmitting(true);
    setError(null);

    try {
      const ok = await savePlaylistReport({
        reporterId: reporterId || '',
        reportedPlaylistId,
        reportedProfileId,
        reasonCategory: selectedReason,
        reasonDetail: '',
      });

      if (ok) {
        if (onSuccess) onSuccess();
        onClose();
      } else {
        setError('신고 접수 중 오류가 발생했습니다.');
      }
    } catch (err) {
      console.error('Report submission error:', err);
      setError('서버 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/40 backdrop-blur-md"
        />

        {/* Modal Card: Modal 2 format (frosted glassmorphism) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 20 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl"
        >
          {/* Top-Right Circular Close Icon */}
          <button
            onClick={onClose}
            aria-label="닫기"
            className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm text-white/80 transition hover:bg-white/30 hover:text-white cursor-pointer"
          >
            ✕
          </button>

          {/* Header */}
          <div className="mb-4 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-red-500/20 px-3.5 py-1 text-xs font-semibold text-red-200 shadow-sm mb-2">
              <ShieldAlert className="w-3.5 h-3.5 text-red-300" />
              <span>콘텐츠 신고하기</span>
            </div>
            <h3 className="text-base font-black text-white tracking-tight drop-shadow truncate">
              "{reportedPlaylistTitle}"
            </h3>
            <p className="text-xs text-white/70 mt-1">
              신고 사유를 선택해 주세요. 관리자 검토 후 조치됩니다.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-white/80">
                신고 사유 카테고리 선택
              </label>
              <div className="space-y-1.5">
                {REPORT_REASONS.map((reason) => {
                  const isSelected = selectedReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReason(reason)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-all border flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-white text-black font-extrabold border-white shadow-md'
                          : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                      }`}
                    >
                      <span>{reason}</span>
                      {isSelected && <Check className="w-4 h-4 text-black" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-red-300/40 bg-red-500/25 p-2.5 text-xs text-red-100 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-300" />
                <span>{error}</span>
              </motion.div>
            )}

            {/* Action: Single full-width primary black button */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-2xl bg-[#1A1A1A] py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] transition hover:bg-black active:scale-[0.98] cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? '신고 접수 중...' : '신고 제출하기'}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ReportModal;
