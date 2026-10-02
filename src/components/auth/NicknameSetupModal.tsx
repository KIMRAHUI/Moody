'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { checkNicknameAvailable, saveUserProfile } from '@/lib/supabase/services';
import { createLocalSession, UserProfile } from '@/lib/auth/providers';

const MUSIC_KEYWORD_OPTIONS = [
  'K-Pop',
  '뮤지컬 / 디즈니 OST',
  '감성 발라드',
  '힐링 인디 / 어쿠스틱',
  'R&B / 소울',
  '힙합',
  '감성 록 / 밴드',
  '피아노 클래식 / 재즈',
  '릴렉스 Lofi / 빗소리',
  '지브리 / 영화 OST',
  '시티팝 / 레트로',
];

interface NicknameSetupModalProps {
  isOpen: boolean;
  onClose?: () => void;
  isMandatory?: boolean; // 별명 설정 필수 여부 (닫기 불가)
  warningNotice?: boolean; // 경고 유무
  currentProfile: UserProfile | null;
  onSuccess: (updatedProfile: UserProfile) => void;
}

export default function NicknameSetupModal({
  isOpen,
  onClose,
  isMandatory = true,
  warningNotice = false,
  currentProfile,
  onSuccess,
}: NicknameSetupModalProps) {
  const [nickname, setNickname] = useState(currentProfile?.nickname || '');
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>(currentProfile?.music_keywords || []);
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isValidated, setIsValidated] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNickname(currentProfile?.nickname || '');
      setSelectedKeywords(currentProfile?.music_keywords || []);
      setError(null);
      setIsValidated(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // 닉네임 유효성 규칙 검사: 2~10자 한글, 영문, 숫자 (공백/특수문자 제외)
  const validateNicknameRule = (val: string): string | null => {
    const trimmed = val.trim();
    if (!trimmed) return '사용할 별명을 입력해 주세요.';
    if (trimmed.length < 2 || trimmed.length > 10) {
      return '별명은 2자 이상 10자 이하로 작성해 주세요.';
    }
    const regex = /^[a-zA-Z0-9가-힣]+$/;
    if (!regex.test(trimmed)) {
      return '한글, 영문, 숫자만 사용 가능하며 공백 및 특수문자는 금지됩니다.';
    }
    return null;
  };

  const handleNicknameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNickname(val);
    setError(null);
    setIsValidated(false);
  };

  const toggleKeyword = (kw: string) => {
    if (selectedKeywords.includes(kw)) {
      setSelectedKeywords(selectedKeywords.filter((k) => k !== kw));
      setError(null);
    } else {
      if (selectedKeywords.length >= 3) {
        setError('음악 취향 키워드는 최대 3개까지 선택할 수 있습니다.');
        return;
      }
      setError(null);
      setSelectedKeywords([...selectedKeywords, kw]);
    }
  };

  const handleCheckDuplicate = async () => {
    const ruleErr = validateNicknameRule(nickname);
    if (ruleErr) {
      setError(ruleErr);
      return false;
    }

    setIsChecking(true);
    setError(null);

    try {
      const isAvailable = await checkNicknameAvailable(nickname, currentProfile?.id);
      if (!isAvailable) {
        setError('이미 다른 유저가 사용 중인 별명입니다.');
        setIsValidated(false);
        setIsChecking(false);
        return false;
      }

      setIsValidated(true);
      setIsChecking(false);
      return true;
    } catch (err) {
      console.error('Check duplicate error:', err);
      setError('중복 확인 중 오류가 발생했습니다.');
      setIsChecking(false);
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const ruleErr = validateNicknameRule(nickname);
    if (ruleErr) {
      setError(ruleErr);
      return;
    }

    setIsSubmitting(true);

    try {
      const isAvailable = await checkNicknameAvailable(nickname, currentProfile?.id);
      if (!isAvailable) {
        setError('이미 사용 중인 별명입니다. 다른 별명을 입력해 주세요.');
        setIsSubmitting(false);
        return;
      }

      // Supabase mood_profiles에 프로필 저장 (INSERT/UPDATE) : 프로필사용 x
      const savedProfile = await saveUserProfile({
        id: currentProfile?.id,
        nickname: nickname.trim(),
        avatar_url: currentProfile?.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(nickname.trim())}`,
        auth_provider: currentProfile?.auth_provider || 'naver',
        music_keywords: selectedKeywords,
      });

      const updated: UserProfile = {
        id: savedProfile?.id || currentProfile?.id || crypto.randomUUID(),
        nickname: savedProfile?.nickname || nickname.trim(),
        avatar_url: savedProfile?.avatar_url || currentProfile?.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(nickname.trim())}`,
        auth_provider: savedProfile?.auth_provider || currentProfile?.auth_provider || 'naver',
        music_keywords: selectedKeywords,
      };

      createLocalSession(updated);

      onSuccess(updated);
      if (onClose && !isMandatory) onClose();
    } catch (err) {
      console.error('Submit nickname error:', err);
      setError('별명 저장 중 오류가 발생했습니다.');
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
          onClick={() => {
            if (!isMandatory && onClose) onClose();
          }}
          className="absolute inset-0 bg-black/40 backdrop-blur-md"
        />

        {/* Modal Card: frosted glassmorphism (matches project cards) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 20 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl"
        >
          {/* Close (only when not mandatory) */}
          {!isMandatory && onClose && (
            <button
              onClick={onClose}
              aria-label="닫기"
              className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm text-white/80 transition hover:bg-white/30 hover:text-white"
            >
              ✕
            </button>
          )}

          {/* Header */}
          <div className="mb-4 text-center">
            <div className="inline-flex items-center rounded-full border border-white/30 bg-white/15 px-3.5 py-1 text-xs font-semibold text-white/90 shadow-sm">
              필수 프로필 및 취향 설정
            </div>
          </div>

          {/* 붉은 경고 배너 (경고 안내 대상 유저) */}
          {warningNotice && (
            <div className="mb-4 rounded-2xl border border-red-400/40 bg-red-500/25 p-3 text-xs font-bold text-red-200 flex items-start gap-2 shadow-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-300 mt-0.5" />
              <span>※ 즉시 변경하지 않으시면 계정 삭제/강퇴 조치됩니다.</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-white/80">
                사용자 별명 (2~10자 / 한글, 영문, 숫자)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={nickname}
                  onChange={handleNicknameChange}
                  maxLength={10}
                  placeholder="예: 뮤직디제이"
                  className="w-full rounded-2xl border border-white/30 bg-white/15 px-4 py-3 pr-24 text-sm text-white placeholder-white/50 shadow-inner outline-none transition focus:border-white/60 focus:bg-white/25 focus:ring-2 focus:ring-white/20"
                />

                <button
                  type="button"
                  onClick={handleCheckDuplicate}
                  disabled={isChecking || !nickname.trim()}
                  className="absolute right-2 top-2 rounded-xl border border-white/30 bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/30 disabled:opacity-40"
                >
                  {isChecking ? '확인 중' : '중복 확인'}
                </button>
              </div>

              {/* Character Counter & Validation Feedback */}
              <div className="mt-2 flex items-center justify-between text-xs">
                {isValidated ? (
                  <span className="font-medium text-emerald-300">사용 가능한 별명입니다!</span>
                ) : (
                  <span className="text-white/50">공백/특수문자 제외 2~10자</span>
                )}
                <span className="text-white/50">{nickname.length} / 10자</span>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-2 rounded-xl border border-red-300/40 bg-red-500/25 p-2.5 text-xs text-red-100"
                >
                  {error}
                </motion.div>
              )}
            </div>

            {/* 음악 취향 키워드 선택 (music_keywords) */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-white/80">
                선호 음악 키워드 (최대 3개 선택)
              </label>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {MUSIC_KEYWORD_OPTIONS.map((kw) => {
                  const isSelected = selectedKeywords.includes(kw);
                  return (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => toggleKeyword(kw)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all border cursor-pointer select-none ${
                        isSelected
                          ? 'bg-white text-black font-extrabold border-white shadow-md scale-105'
                          : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                      }`}
                    >
                      {kw}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action: black button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || !nickname.trim()}
                className="w-full rounded-2xl bg-[#1A1A1A] py-3.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,0,0,0.6)] transition hover:bg-black active:scale-[0.98] disabled:opacity-50"
              >
                {isSubmitting ? '저장 후 서비스 입장...' : '별명 및 취향 설정 완료'}
              </button>
            </div>
          </form>

          {/* Bottom description */}
          <p className="mt-4 border-t border-white/15 pt-3 text-center text-xs leading-relaxed text-white/75">
            별명을 설정해야 Moody를 시작할 수 있어요.
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
