'use client';

import React from 'react';

interface GlobalLoadingSpinnerProps {
  isLoading?: boolean;
  message?: string;
  fullScreen?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const GlobalLoadingSpinner: React.FC<GlobalLoadingSpinnerProps> = ({
  isLoading = true,
  fullScreen = true,
  size = 'md',
}) => {
  if (!isLoading) return null;

  const sizeClasses = {
    sm: 'w-10 h-10',
    md: 'w-20 h-20 sm:w-24 sm:h-24',
    lg: 'w-28 h-28 sm:w-32 sm:h-32',
  };

  const containerContent = (
    <div className="flex flex-col items-center justify-center text-white select-none animate-fadeIn pointer-events-none">
      {/* 리얼 회전 LP 레코드 턴테이블 스피너 */}
      <div className="relative flex items-center justify-center">
        {/* 화사한 메탈릭 화이트 백드롭 글로우 */}
        <div className="absolute inset-0 bg-white/20 rounded-full blur-2xl animate-pulse" />
        
        {/* 실제 회전하는 리얼 LP 바이닐 디스크 */}
        <div className={`relative ${sizeClasses[size]} rounded-full bg-gradient-to-tr from-[#0b0b0e] via-[#16161c] to-[#08080a] border-2 border-white/40 shadow-[0_15px_35px_rgba(0,0,0,0.6)] flex items-center justify-center animate-[spin_2.8s_linear_infinite] backdrop-blur-xl ring-1 ring-white/30 overflow-hidden`}>
          
          {/* 리얼 LP 메탈릭 하이라이트 빛 반사 선 (Conic Glare Line Sheen) */}
          <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg_at_50%_50%,transparent_0deg,rgba(255,255,255,0.22)_40deg,transparent_80deg,transparent_180deg,rgba(255,255,255,0.22)_220deg,transparent_260deg)] pointer-events-none" />

          {/* LP 바이닐 다중 정교 음각 트랙 라인 (Concentric Grooves) */}
          <div className="absolute inset-1.5 rounded-full border border-white/20 opacity-80 pointer-events-none" />
          <div className="absolute inset-3 rounded-full border border-white/10 opacity-60 pointer-events-none" />
          <div className="absolute inset-4.5 rounded-full border border-white/20 opacity-75 pointer-events-none" />
          <div className="absolute inset-6 rounded-full border border-white/10 opacity-50 pointer-events-none" />
          <div className="absolute inset-7.5 rounded-full border border-white/15 opacity-60 pointer-events-none" />

          {/* LP 라벨 스핀들 중앙 원 (실버/화이트 메탈릭 라벨) */}
          <div className="relative z-10 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-gradient-to-br from-zinc-100 via-white to-zinc-300 border border-white/80 flex items-center justify-center shadow-md">
            {/* 스핀들 핀홀 구멍 */}
            <div className="w-2 h-2 rounded-full bg-[#0d0d10] border border-zinc-400 shadow-inner" />
          </div>
        </div>
      </div>

      {/* 모노크롬 미니멀 사운드 웨이브 바 */}
      <div className="flex items-end justify-center gap-1.5 h-3.5 mt-6">
        <div className="w-1 bg-white/90 rounded-full animate-[pulse_0.7s_infinite] h-full" />
        <div className="w-1 bg-white/50 rounded-full animate-[pulse_0.7s_infinite_0.15s] h-2.5" />
        <div className="w-1 bg-white/90 rounded-full animate-[pulse_0.7s_infinite_0.3s] h-full" />
        <div className="w-1 bg-white/50 rounded-full animate-[pulse_0.7s_infinite_0.45s] h-2" />
      </div>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-md flex items-center justify-center p-4">
        {containerContent}
      </div>
    );
  }

  return containerContent;
};
