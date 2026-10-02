'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { getLocalSession } from '@/lib/auth/providers';
import { fetchGroupByInviteCode } from '@/lib/supabase/services';
import { SocialAuthModal } from '@/components/auth/SocialAuthModal';
import ReportModal from '@/components/common/ReportModal';
import { Users, Music, ShieldCheck, ArrowRight, Siren } from 'lucide-react';

interface GroupInfo {
  playlistId: string;
  title: string;
  ownerNickname: string;
  trackCount: number;
  memberCount: number;
}

export default function GroupInvitePage() {
  const params = useParams();
  const router = useRouter();
  const rawCode = params?.code;
  const code = Array.isArray(rawCode) ? rawCode[0] : rawCode || '';

  const [groupInfo, setGroupInfo] = useState<GroupInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!code) {
      setIsNotFound(true);
      setIsLoading(false);
      return;
    }

    fetchGroupByInviteCode(code).then((info) => {
      if (info) {
        setGroupInfo(info);
      } else {
        setIsNotFound(true);
      }
      setIsLoading(false);
    });
  }, [code]);

  const handleJoinConfirm = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('mood_pending_invite_code', code);
    }
    const localUser = getLocalSession();
    if (localUser?.id) {
      router.replace('/');
    } else {
      setShowAuthModal(true);
    }
  };

  const handleCancel = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mood_pending_invite_code');
    }
    router.replace('/');
  };

  const currentUser = getLocalSession();

  return (
    <main className="min-h-screen relative flex items-center justify-center text-white font-sans overflow-hidden px-4 sm:px-6 select-none">
      {/* 뽀얀 화이트 모드 따뜻한 배경 레이어 */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none">
        <div
          className="w-full h-full bg-cover bg-center brightness-[0.95] contrast-[1.05] scale-105 transform-gpu"
          style={{ backgroundImage: "url('/images/bg-warm-gradient.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40" />
      </div>

      {/* 뽀얀 아이폰 Liquid Glassmorphism 카드 */}
      <div className="relative z-10 w-full max-w-sm overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-6 text-white shadow-[0_25px_60px_0_rgba(0,0,0,0.4)] backdrop-blur-2xl text-center space-y-4">
        {isLoading ? (
          <div className="py-10 space-y-3">
            <div className="w-8 h-8 border-3 border-white border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-bold text-white/80">그룹 초대 정보를 확인하고 있습니다...</p>
          </div>
        ) : isNotFound ? (
          <div className="py-6 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 text-red-300 flex items-center justify-center mx-auto shadow-md">
              <Users className="w-6 h-6" />
            </div>
            <h1 className="text-base font-black text-white">유효하지 않은 초대 링크</h1>
            <p className="text-xs text-white/75 leading-relaxed break-keep">
              존재하지 않거나 만료된 그룹 룸 초대 링크입니다. 초대 코드를 다시 확인해 주세요.
            </p>
            <button
              onClick={handleCancel}
              className="w-full mt-2 py-3 text-xs font-extrabold text-white bg-white/25 hover:bg-white/35 rounded-2xl border border-white/40 shadow-lg active:scale-95 transition-all cursor-pointer backdrop-blur-xl"
            >
              홈으로 돌아가기
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Header Icon */}
            <div className="relative w-12 h-12 rounded-2xl bg-white/15 border border-white/30 text-white flex items-center justify-center mx-auto shadow-md">
              <Users className="w-6 h-6 animate-pulse" />
            </div>

            <div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/30 mb-1.5 shadow-xs">
                <ShieldCheck className="w-3 h-3 text-teal-300" />
                <span>안전한 그룹 룸 초대</span>
              </span>
              <h1 className="text-base font-black text-white tracking-tight drop-shadow">
                그룹 룸에 초대되었어요!
              </h1>
            </div>

            {/* Group Details Card */}
            <div className="p-3.5 rounded-2xl bg-white/10 border border-white/25 text-left space-y-2 relative">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-white/70">방장 (DJ)</span>
                <span className="text-xs font-black text-white">{groupInfo?.ownerNickname}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-2">
                <span className="text-[11px] font-bold text-white/70">그룹 룸 제목</span>
                <span className="text-xs font-bold text-white truncate max-w-[170px]">{groupInfo?.title}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-2">
                <span className="text-[11px] font-bold text-white/70">참여 멤버</span>
                <span className="text-xs font-bold text-teal-200 flex items-center gap-1">
                  <Users className="w-3 h-3 text-teal-300" />
                  <span>{groupInfo?.memberCount || 1}명 참여 중</span>
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/15 pt-2">
                <span className="text-[11px] font-bold text-white/70">수록곡 수</span>
                <span className="text-xs font-bold text-white flex items-center gap-1">
                  <Music className="w-3 h-3 text-white/80" />
                  <span>총 {groupInfo?.trackCount}곡</span>
                </span>
              </div>
            </div>

            {reportNotice && (
              <div className="p-2.5 rounded-xl border border-teal-400/40 bg-teal-500/20 text-xs font-bold text-teal-200">
                {reportNotice}
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={handleJoinConfirm}
                className="w-full py-3.5 text-xs font-black text-white bg-white/25 hover:bg-white/35 rounded-2xl border border-white/40 shadow-lg backdrop-blur-xl active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>그룹 룸 참여하기</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (!currentUser) {
                      setShowAuthModal(true);
                      return;
                    }
                    setShowReportModal(true);
                  }}
                  className="flex-1 py-2.5 text-xs font-bold text-red-200 bg-red-500/20 hover:bg-red-500/35 rounded-2xl border border-red-400/40 transition-colors cursor-pointer active:scale-95 flex items-center justify-center gap-1"
                >
                  <Siren className="w-3.5 h-3.5 text-red-300" />
                  <span>신고하기</span>
                </button>
                <button
                  onClick={handleCancel}
                  className="flex-1 py-2.5 text-xs font-bold text-white bg-white/15 hover:bg-white/25 rounded-2xl border border-white/30 transition-colors cursor-pointer active:scale-95"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <SocialAuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />

      {groupInfo && (
        <ReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          reporterId={currentUser?.id}
          reportedPlaylistId={groupInfo.playlistId}
          reportedPlaylistTitle={groupInfo.title}
          onSuccess={() => {
            setReportNotice('이 그룹 룸에 대한 신고가 접수되었습니다.');
          }}
        />
      )}
    </main>
  );
}
