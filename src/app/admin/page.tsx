'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  Lock,
  Users,
  Search,
  Edit3,
  Trash2,
  LogOut,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Siren,
  ShieldAlert,
  FileText,
  Check,
  X,
  Heart,
} from 'lucide-react';
import Link from 'next/link';
import {
  fetchAllUserProfiles,
  adminRequestNicknameChange,
  adminDeleteProfile,
  fetchPlaylistReports,
  processPlaylistReport,
  adminRequestPlaylistTitleChange,
  resetAllPlaylistLikes,
} from '@/lib/supabase/services';
import { UserProfile } from '@/lib/auth/providers';
import { PlaylistReport } from '@/lib/music/types';
import Modal from '@/components/common/Modal';

export default function AdminPage() {
  const [pinInput, setPinInput] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<'users' | 'reports'>('users');

  // User Profiles State
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [isLoadingProfiles, setIsLoadingProfiles] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Reports State
  const [reports, setReports] = useState<PlaylistReport[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [reportSearchTerm, setReportSearchTerm] = useState('');

  // Modal Control State
  const [requestTargetUser, setRequestTargetUser] = useState<UserProfile | null>(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserProfile | null>(null);
  const [showResetLikesModal, setShowResetLikesModal] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  const handleResetLikesConfirm = async () => {
    setIsSubmittingAction(true);
    try {
      const ok = await resetAllPlaylistLikes();
      setShowResetLikesModal(false);
      if (ok) {
        setNoticeMessage('모든 플레이리스트의 좋아요 카운트가 0으로 성공적으로 초기화되었습니다.');
        loadReports();
        loadUserProfiles();
      } else {
        setNoticeMessage('좋아요 초기화 중 오류가 발생했습니다.');
      }
    } catch (err) {
      setShowResetLikesModal(false);
      setNoticeMessage('서버 오류가 발생했습니다.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Master PIN Submit (Server-side API Validation)
  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsAuthenticated(true);
        setAuthError('');
        loadUserProfiles();
        loadReports();
      } else {
        setAuthError(data.error || '마스터 PIN 번호가 일치하지 않습니다.');
      }
    } catch (err) {
      setAuthError('PIN 검증 처리 중 오류가 발생했습니다.');
    }
  };

  // Fetch Profiles
  const loadUserProfiles = async () => {
    setIsLoadingProfiles(true);
    try {
      const data = await fetchAllUserProfiles();
      setProfiles(data as UserProfile[]);
    } catch (err) {
      console.error('Fetch admin profiles error:', err);
    } finally {
      setIsLoadingProfiles(false);
    }
  };

  // Fetch Reports
  const loadReports = async () => {
    setIsLoadingReports(true);
    try {
      const data = await fetchPlaylistReports();
      setReports(data);
    } catch (err) {
      console.error('Fetch reports error:', err);
    } finally {
      setIsLoadingReports(false);
    }
  };

  const handleRefresh = () => {
    if (activeTab === 'users') {
      loadUserProfiles();
    } else {
      loadReports();
    }
  };

  // Send Nickname Change Request
  const handleSendNicknameRequest = async () => {
    if (!requestTargetUser) return;
    setIsSubmittingAction(true);

    try {
      const targetName = requestTargetUser.nickname;
      const success = await adminRequestNicknameChange(requestTargetUser.id);

      setRequestTargetUser(null);
      if (success) {
        setNoticeMessage(`유저 "${targetName}" 님에게 별명 변경 요청을 성공적으로 전송했습니다. (3일 시한 제한)`);
        loadUserProfiles();
      } else {
        setNoticeMessage('별명 변경 요청 전송 중 오류가 발생했습니다.');
      }
    } catch (err) {
      setRequestTargetUser(null);
      setNoticeMessage('서버 오류가 발생했습니다.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Delete User Confirm
  const handleDeleteUserConfirm = async () => {
    if (!deleteTargetUser) return;
    setIsSubmittingAction(true);

    try {
      const targetName = deleteTargetUser.nickname;
      const success = await adminDeleteProfile(deleteTargetUser.id);

      setDeleteTargetUser(null);
      if (success) {
        setNoticeMessage(`유저 "${targetName}" 계정이 성공적으로 삭제되었습니다.`);
        loadUserProfiles();
      } else {
        setNoticeMessage('유저 삭제 중 오류가 발생했습니다.');
      }
    } catch (err) {
      setDeleteTargetUser(null);
      setNoticeMessage('서버 오류가 발생했습니다.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Process Report Action
  const handleReportAction = async (
    report: PlaylistReport,
    actionType: 'DELETE' | 'WARNING_TITLE' | 'WARNING_NICKNAME' | 'DISMISS'
  ) => {
    setIsSubmittingAction(true);
    try {
      const ok = await processPlaylistReport(report.id, actionType);
      if (ok) {
        let msg = '신고건이 성공적으로 조치되었습니다.';
        if (actionType === 'DELETE') {
          msg = `신고된 보관함 "${report.reportedPlaylistTitle}"이(가) 삭제 처리되었습니다.`;
        } else if (actionType === 'WARNING_TITLE') {
          msg = `보관함 소유 유저에게 보관함 이름 변경 요청을 발송했습니다. (3일 이내 미변경 시 삭제)`;
        } else if (actionType === 'WARNING_NICKNAME') {
          msg = `유저 "${report.reportedProfileNickname}" 님에게 별명 변경 요청을 발송했습니다. (3일 시한)`;
        } else if (actionType === 'DISMISS') {
          msg = '신고건을 기각(완료) 처리했습니다.';
        }
        setNoticeMessage(msg);
        loadReports();
      } else {
        setNoticeMessage('조치 처리 중 오류가 발생했습니다.');
      }
    } catch (err) {
      console.error('Process report error:', err);
      setNoticeMessage('서버 오류가 발생했습니다.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Elapsed Days Helper
  const getElapsedDaysText = (requestedAtStr?: string) => {
    if (!requestedAtStr) return '0일 차';
    const requestedAt = new Date(requestedAtStr);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - requestedAt.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return `${diffDays}일 경과`;
  };

  const filteredProfiles = profiles.filter(
    (p) =>
      p.nickname?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.id?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredReports = reports.filter(
    (r) =>
      r.reportedPlaylistTitle?.toLowerCase().includes(reportSearchTerm.toLowerCase()) ||
      r.reporterNickname?.toLowerCase().includes(reportSearchTerm.toLowerCase()) ||
      r.reportedProfileNickname?.toLowerCase().includes(reportSearchTerm.toLowerCase()) ||
      r.reasonCategory?.toLowerCase().includes(reportSearchTerm.toLowerCase())
  );

  return (
    <main className="relative min-h-screen font-sans text-white overflow-x-hidden select-none">
      {/* Background Layer */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none">
        <div
          className="w-full h-full bg-cover bg-center brightness-[0.9] contrast-[1.05] scale-105"
          style={{ backgroundImage: "url('/images/bg-warm-gradient.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/20 to-black/50 backdrop-blur-xs" />
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 p-4 sm:p-8 min-h-screen flex flex-col justify-center">
        {!isAuthenticated ? (
          /* Authentication Screen */
          <div className="mx-auto w-full max-w-md my-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="overflow-hidden rounded-3xl border border-white/35 bg-white/20 p-8 shadow-[0_25px_60px_0_rgba(0,0,0,0.35)] backdrop-blur-2xl text-white"
            >
              <div className="mb-6 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-400/20 to-amber-600/30 text-amber-300 shadow-lg backdrop-blur-md">
                  <ShieldCheck className="h-9 w-9" />
                </div>
                <h1 className="text-2xl font-black text-white tracking-tight drop-shadow-md">
                  Moody 관리자 모드
                </h1>
                <p className="mt-1.5 text-xs text-white/80 font-medium">
                  Master PIN 암호를 입력하여 관리자 시스템에 접속하세요.
                </p>
              </div>

              <form onSubmit={handlePinSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-white/90 drop-shadow-xs">
                    관리자 Master PIN
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Master PIN 번호 입력"
                      className="w-full rounded-xl border border-white/30 bg-white/15 px-4 py-3 pl-10 text-sm text-white placeholder-white/50 shadow-inner outline-none transition focus:border-amber-300 focus:bg-white/25 focus:ring-1 focus:ring-amber-300"
                    />
                    <Lock className="absolute left-3 top-3.5 h-4 w-4 text-white/50" />
                  </div>
                  {authError && (
                    <p className="mt-2 text-xs font-semibold text-red-300 flex items-center gap-1 bg-red-500/20 border border-red-500/30 rounded-lg p-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400" /> {authError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 py-3.5 text-sm font-extrabold text-black shadow-lg transition hover:brightness-110 active:scale-[0.98]"
                >
                  대시보드 로그인
                </button>
              </form>

              <div className="mt-6 text-center">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white transition"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> 홈 메인으로 돌아가기
                </Link>
              </div>
            </motion.div>
          </div>
        ) : (
          /* Admin Dashboard */
          <div className="mx-auto max-w-6xl w-full space-y-6">
            {/* Top Navigation Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/35 bg-white/20 p-6 shadow-[0_15px_35px_0_rgba(0,0,0,0.3)] backdrop-blur-2xl">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-400/20 to-amber-600/30 text-amber-300 shadow-md">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-black text-white tracking-tight drop-shadow">
                      Moody 통합 관리 시스템
                    </h1>
                    <span className="rounded-full border border-amber-300/40 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 shadow-xs">
                      Admin Control
                    </span>
                  </div>
                  <p className="text-xs text-white/80 font-medium">
                    유저 프로필 제재, 별명/보관함 3일 시한 변경 요청 및 신고 조치 관리
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowResetLikesModal(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/35 cursor-pointer shadow-sm"
                  title="모든 플레이리스트의 좋아요 수 0으로 초기화"
                >
                  <Heart className="h-3.5 w-3.5 fill-rose-300 text-rose-300" /> 좋아요 전체 초기화
                </button>
                <Link
                  href="/"
                  className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/25"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> 메인 홈
                </Link>
                <button
                  onClick={handleRefresh}
                  disabled={isLoadingProfiles || isLoadingReports}
                  className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/25 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${(isLoadingProfiles || isLoadingReports) ? 'animate-spin' : ''}`} /> 새로고침
                </button>
                <button
                  onClick={() => setIsAuthenticated(false)}
                  className="flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/20 px-3.5 py-2 text-xs font-bold text-red-200 transition hover:bg-red-500/35 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> 로그아웃
                </button>
              </div>
            </div>

            {/* Tab Navigation Controls */}
            <div className="flex items-center gap-2 border-b border-white/20 pb-2">
              <button
                onClick={() => setActiveTab('users')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-extrabold transition-all cursor-pointer border ${
                  activeTab === 'users'
                    ? 'bg-white text-black border-white shadow-lg scale-105'
                    : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>유저 프로필 관리 ({profiles.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('reports')}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-extrabold transition-all cursor-pointer border ${
                  activeTab === 'reports'
                    ? 'bg-red-500 text-white border-red-400 shadow-lg scale-105'
                    : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                }`}
              >
                <Siren className="w-4 h-4 text-red-300" />
                <span>신고 목록 및 조치 ({reports.filter((r) => r.status === 'PENDING').length}건 대기)</span>
              </button>
            </div>

            {/* Content View 1: User Profiles Management */}
            {activeTab === 'users' && (
              <div className="space-y-4">
                {/* Stats Summary */}
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="rounded-2xl border border-white/30 bg-white/15 p-4 backdrop-blur-xl shadow-lg">
                    <div className="text-xs font-semibold text-white/80">총 가입 유저</div>
                    <div className="mt-1.5 text-2xl font-black text-white drop-shadow">{profiles.length}명</div>
                  </div>
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/20 p-4 backdrop-blur-xl shadow-lg">
                    <div className="text-xs font-semibold text-amber-200">응답 대기 유저</div>
                    <div className="mt-1.5 text-2xl font-black text-amber-300 drop-shadow">
                      {profiles.filter((p) => p.nickname_status === 'PENDING').length}명
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-400/35 bg-emerald-400/15 p-4 backdrop-blur-xl shadow-lg">
                    <div className="text-xs font-semibold text-emerald-200">변경 완료 / 정상</div>
                    <div className="mt-1.5 text-2xl font-black text-emerald-300 drop-shadow">
                      {profiles.filter((p) => p.nickname_status !== 'PENDING').length}명
                    </div>
                  </div>
                  <div className="rounded-2xl border border-yellow-400/35 bg-yellow-400/15 p-4 backdrop-blur-xl shadow-lg">
                    <div className="text-xs font-semibold text-yellow-200">소셜 인증 유저</div>
                    <div className="mt-1.5 text-2xl font-black text-yellow-300 drop-shadow">
                      {profiles.filter((p) => p.auth_provider === 'kakao' || p.auth_provider === 'naver').length}명
                    </div>
                  </div>
                </div>

                {/* User Search & Table */}
                <div className="rounded-3xl border border-white/35 bg-white/20 p-6 shadow-[0_20px_50px_0_rgba(0,0,0,0.3)] backdrop-blur-2xl space-y-4">
                  <div className="relative">
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="유저 별명 또는 ID 검색..."
                      className="w-full rounded-2xl border border-white/30 bg-white/15 px-4 py-3 pl-11 text-sm text-white placeholder-white/50 shadow-inner outline-none transition focus:border-amber-300 focus:bg-white/25"
                    />
                    <Search className="absolute left-4 top-3.5 h-4 w-4 text-white/50" />
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-white/25 bg-black/20">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/25 bg-white/15 text-white font-bold uppercase tracking-wider">
                        <tr>
                          <th className="px-4 py-3.5">프로필</th>
                          <th className="px-4 py-3.5">유저 ID</th>
                          <th className="px-4 py-3.5">별명 (닉네임)</th>
                          <th className="px-4 py-3.5">상태 (경과 일수)</th>
                          <th className="px-4 py-3.5">로그인 방식</th>
                          <th className="px-4 py-3.5 text-right">관리 조치</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/15 text-white">
                        {filteredProfiles.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-white/60 font-medium">
                              등록된 유저가 없거나 검색 결과가 없습니다.
                            </td>
                          </tr>
                        ) : (
                          filteredProfiles.map((user) => (
                            <tr key={user.id} className="transition hover:bg-white/15">
                              <td className="px-4 py-3">
                                <img
                                  src={user.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${user.id}`}
                                  alt={user.nickname}
                                  className="h-9 w-9 rounded-xl border border-white/30 bg-white/20 object-cover shadow-sm"
                                />
                              </td>
                              <td className="px-4 py-3 font-mono text-[11px] text-white/70">{user.id}</td>
                              <td className="px-4 py-3 font-extrabold text-white text-sm drop-shadow-xs">
                                {user.nickname}
                              </td>
                              <td className="px-4 py-3">
                                {user.nickname_status === 'PENDING' ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/25 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-xs">
                                    <Clock className="h-3 w-3 text-amber-300 animate-pulse" />
                                    응답 대기 ({getElapsedDaysText(user.nickname_requested_at)})
                                  </span>
                                ) : (
                                  <span className="inline-block rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                                    변경 완료
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                                    user.auth_provider === 'naver'
                                      ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/40'
                                      : user.auth_provider === 'kakao'
                                      ? 'bg-yellow-500/30 text-yellow-200 border border-yellow-400/40'
                                      : 'bg-white/20 text-white border border-white/30'
                                  }`}
                                >
                                  {user.auth_provider || '소셜'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => setRequestTargetUser(user)}
                                    className="flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-400/25 px-2.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400/40 cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" /> 별명 변경 요청
                                  </button>
                                  <button
                                    onClick={() => setDeleteTargetUser(user)}
                                    className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/25 px-2.5 py-1.5 text-xs font-bold text-red-200 transition hover:bg-red-500/40 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> 삭제
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Content View 2: Reports & Moderation Management */}
            {activeTab === 'reports' && (
              <div className="rounded-3xl border border-white/35 bg-white/20 p-6 shadow-[0_20px_50px_0_rgba(0,0,0,0.3)] backdrop-blur-2xl space-y-4">
                {/* Search Bar */}
                <div className="relative">
                  <input
                    type="text"
                    value={reportSearchTerm}
                    onChange={(e) => setReportSearchTerm(e.target.value)}
                    placeholder="신고된 보관함 제목, 신고자 또는 피신고자 닉네임 검색..."
                    className="w-full rounded-2xl border border-white/30 bg-white/15 px-4 py-3 pl-11 text-sm text-white placeholder-white/50 shadow-inner outline-none transition focus:border-red-400 focus:bg-white/25"
                  />
                  <Search className="absolute left-4 top-3.5 h-4 w-4 text-white/50" />
                </div>

                {/* Reports Table */}
                <div className="overflow-x-auto rounded-2xl border border-white/25 bg-black/20">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/25 bg-white/15 text-white font-bold uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3.5">신고 대상 보관함</th>
                        <th className="px-4 py-3.5">신고자 / 피신고자</th>
                        <th className="px-4 py-3.5">신고 사유 및 상세 내용</th>
                        <th className="px-4 py-3.5">상태 / 접수 시각</th>
                        <th className="px-4 py-3.5 text-right">조치 및 처리</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/15 text-white">
                      {filteredReports.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-12 text-center text-white/60 font-medium">
                            접수된 신고 내역이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        filteredReports.map((report) => (
                          <tr key={report.id} className="transition hover:bg-white/15">
                            <td className="px-4 py-3 font-extrabold text-white text-sm drop-shadow-xs max-w-[200px] truncate">
                              {report.reportedPlaylistTitle}
                            </td>
                            <td className="px-4 py-3 space-y-1">
                              <div className="text-[11px] font-bold text-white/90">
                                신고자: <span className="text-amber-200">{report.reporterNickname}</span>
                              </div>
                              <div className="text-[11px] font-bold text-white/70">
                                피신고자: <span className="text-red-200">{report.reportedProfileNickname}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 max-w-[250px]">
                              <span className="inline-block rounded-full bg-red-500/25 border border-red-400/40 px-2 py-0.5 text-[10px] font-bold text-red-200 mb-1">
                                {report.reasonCategory}
                              </span>
                              {report.reasonDetail && (
                                <p className="text-[11px] text-white/80 line-clamp-2">{report.reasonDetail}</p>
                              )}
                            </td>
                            <td className="px-4 py-3 space-y-1">
                              {report.status === 'PENDING' ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-400/50 bg-red-500/30 px-2.5 py-0.5 text-[10px] font-black text-red-200">
                                  <Clock className="w-3 h-3 text-red-300 animate-pulse" />
                                  처리 대기
                                </span>
                              ) : report.status === 'DISMISSED' ? (
                                <span className="inline-block rounded-full border border-gray-400/40 bg-gray-500/20 px-2.5 py-0.5 text-[10px] font-bold text-gray-300">
                                  기각 처리
                                </span>
                              ) : (
                                <span className="inline-block rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                                  조치 완료
                                </span>
                              )}
                              <div className="text-[10px] text-white/50">
                                {new Date(report.createdAt).toLocaleString('ko-KR')}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end flex-wrap gap-1.5">
                                <button
                                  onClick={() => handleReportAction(report, 'DELETE')}
                                  disabled={isSubmittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-[11px] font-extrabold border border-red-400 shadow-sm transition cursor-pointer"
                                  title="보관함 즉시 삭제"
                                >
                                  삭제
                                </button>
                                <button
                                  onClick={() => handleReportAction(report, 'WARNING_TITLE')}
                                  disabled={isSubmittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/30 hover:bg-amber-500/50 text-amber-200 text-[11px] font-bold border border-amber-400/40 transition cursor-pointer"
                                  title="3일 안 변경 요청"
                                >
                                  보관함 제목 변경 요청
                                </button>
                                <button
                                  onClick={() => handleReportAction(report, 'WARNING_NICKNAME')}
                                  disabled={isSubmittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-purple-500/30 hover:bg-purple-500/50 text-purple-200 text-[11px] font-bold border border-purple-400/40 transition cursor-pointer"
                                  title="별명 3일 변경 요청"
                                >
                                  별명 변경 요청
                                </button>
                                <button
                                  onClick={() => handleReportAction(report, 'DISMISS')}
                                  disabled={isSubmittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white/80 text-[11px] font-bold border border-white/25 transition cursor-pointer"
                                  title="신고 무효/기각"
                                >
                                  신고 기각
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 1. Common Modal: Nickname Change Request Confirm */}
      <Modal
        isOpen={!!requestTargetUser}
        onClose={() => setRequestTargetUser(null)}
        title="유저 별명 변경 요청 전송"
        icon={<AlertTriangle className="h-6 w-6 text-amber-300" />}
        description={`유저 "${requestTargetUser?.nickname}" 님에게 별명 변경 경고 요청을 전송하시겠습니까? 전송 후 '응답 대기' 상태로 전환되며 3일 경과 일수가 추적됩니다.`}
        confirmText="요청 전송"
        cancelText="닫기"
        onConfirm={handleSendNicknameRequest}
        isSubmitting={isSubmittingAction}
      />

      {/* 2. Common Modal: Delete User Confirm */}
      <Modal
        isOpen={!!deleteTargetUser}
        onClose={() => setDeleteTargetUser(null)}
        title="유저 계정 삭제"
        icon={<AlertTriangle className="h-6 w-6 text-red-400" />}
        description={`정말로 유저 "${deleteTargetUser?.nickname}" 님을 삭제 조치하시겠습니까?`}
        confirmText="삭제"
        cancelText="닫기"
        variant="danger"
        onConfirm={handleDeleteUserConfirm}
        isSubmitting={isSubmittingAction}
      />

      {/* 3. Common Modal: Action Complete Notice */}
      <Modal
        isOpen={!!noticeMessage}
        onClose={() => setNoticeMessage(null)}
        title="처리 완료"
        icon={<CheckCircle2 className="h-6 w-6 text-emerald-400" />}
        description={noticeMessage || ''}
        confirmText="확인"
        onConfirm={() => setNoticeMessage(null)}
      />

      {/* 4. Reset All Likes Modal */}
      <Modal
        isOpen={showResetLikesModal}
        onClose={() => setShowResetLikesModal(false)}
        title="좋아요 카운트 전체 초기화"
        icon={<Heart className="h-6 w-6 fill-rose-400 text-rose-400" />}
        description="정말로 모든 플레이리스트의 좋아요 수 및 하트 기록을 0으로 초기화하시겠습니까? 이 작업은 되돌릴 수 없습니다."
        confirmText="초기화 실행"
        cancelText="닫기"
        variant="danger"
        onConfirm={handleResetLikesConfirm}
        isSubmitting={isSubmittingAction}
      />
    </main>
  );
}
