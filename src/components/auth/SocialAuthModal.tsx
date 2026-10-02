'use client';

import React from 'react';
import { X } from 'lucide-react';
import { signInWithKakao, signInWithNaver, signInAsGuest } from '@/lib/auth/providers';

interface SocialAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (user: any) => void;
}

export const SocialAuthModal: React.FC<SocialAuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4 animate-in fade-in duration-200">
      {/* iOS Liquid Glassmorphism Modal Card */}
      <div className="relative w-full max-w-sm rounded-3xl bg-white/20 backdrop-blur-2xl border border-white/35 p-6 shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] text-white">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/30 border border-white/30 text-white transition-all shadow-md active:scale-95 cursor-pointer"
          title="닫기"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6 pt-2">
          <h3 className="text-xl font-black text-white tracking-tight drop-shadow break-keep">
            Moody 시작하기
          </h3>
          <p className="text-xs text-white/85 mt-1.5 font-medium leading-relaxed break-keep">
            내 기분을 알아주는 Moody와 함께해요
          </p>
        </div>

        {/* Social & Guest Buttons */}
        <div className="space-y-2.5">
          <button
            onClick={() => signInWithKakao()}
            className="w-full bg-[#FEE500]/95 backdrop-blur-md text-[#191919] font-extrabold text-xs py-3.5 px-4 rounded-2xl border border-[#FEE500]/50 flex items-center justify-center shadow-lg hover:bg-[#FEE500] active:scale-98 transition-all cursor-pointer"
          >
            <span>카카오로 시작하기</span>
          </button>

          <button
            onClick={() => signInWithNaver()}
            className="w-full bg-[#03C75A]/95 backdrop-blur-md text-white font-extrabold text-xs py-3.5 px-4 rounded-2xl border border-[#02B150]/50 flex items-center justify-center shadow-lg hover:bg-[#03C75A] active:scale-98 transition-all cursor-pointer"
          >
            <span>네이버로 시작하기</span>
          </button>

          <button
            onClick={async () => {
              const guestUser = await signInAsGuest('Moody 리스너');
              if (onSuccess) onSuccess(guestUser);
              onClose();
            }}
            className="w-full bg-white/20 hover:bg-white/30 backdrop-blur-md text-white font-extrabold text-xs py-3.5 px-4 rounded-2xl border border-white/35 flex items-center justify-center shadow-lg active:scale-98 transition-all cursor-pointer"
          >
            <span>게스트로 시작하기 (체험 모드)</span>
          </button>
        </div>

        <p className="text-[10px] text-center text-white/60 mt-6 font-medium break-keep">
          로그인 시 서비스 이용약관 및 개인정보 처리방침에 동의하게 됩니다.
        </p>
      </div>
    </div>
  );
};

