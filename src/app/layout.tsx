import type { Metadata } from 'next';
import './globals.css';
import { LoadingProvider } from '@/context/LoadingContext';

export const metadata: Metadata = {
  title: 'Moody | 실시간 표정 기반 음악 추천 레트로 웹 플레이어',
  description: '웹캠으로 표정을 분석하여 당신의 무드에 어울리는 음악 플레이리스트와 LLM 감성 코멘트를 함께 제공하는 레트로 턴테이블 플레이어',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="bg-[#FDFBF7] text-[#1A1A1A] antialiased selection:bg-black selection:text-white min-h-screen">
        <LoadingProvider>
          {children}
        </LoadingProvider>
      </body>
    </html>
  );
}
